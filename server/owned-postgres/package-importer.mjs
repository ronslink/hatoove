/** Privileged transactional content publisher. Never imported by the HTTP runtime. */
import { readFile } from 'node:fs/promises';
import { validatePackage, packageHash, canonicalJson, objectiveItems, validatePlayback, validateCompleteMembers } from '../package-contract.mjs';
import { readMediaBytes } from '../media-contract.mjs';
import { BODY_LIMIT_BYTES } from '../owned-api.mjs';

const fail=message=>{const e=new Error(message);e.code='package_conflict';throw e;};
export async function importPackage(pool,input,{dryRun=false,publisher='content-cli',mediaRoot,activation='new-release',expectedRelease}={}) {
  const p=validatePackage(input);
  if(typeof publisher!=='string'||!publisher.trim()||publisher.length>200) throw new Error('publisher required');
  if(!['new-release','none','if-missing','if-current'].includes(activation)) throw new Error('invalid release activation');
  if(activation==='if-current'?!/^v[1-9][0-9]*$/.test(expectedRelease??''):expectedRelease!==undefined)throw new Error('invalid expected release');
  // Explicit publication verifies bytes before BEGIN. Initialization first locks/checks the head:
  // an existing installation must not need unused bundled media or change its selected release.
  if(!['if-missing','if-current'].includes(activation)) for(const media of p.media||[]) await readMediaBytes(media,{mediaRoot});
  const client=await pool.connect();
  const changes=[];
  const commands=[];
  let begun=false;
  const plan=(description,sql,params)=>{changes.push(description);commands.push([sql,params]);};
  try {
    const role=(await client.query(`SELECT current_user=(SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname=current_schema()) AS publisher`)).rows[0];
    if(!role.publisher) throw new Error('content publishing requires the schema-owner migration role');
    if(['if-missing','if-current'].includes(activation)) {
      await client.query('BEGIN');begun=true;
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,7351))",[p.exam.id]);
      const head=(await client.query('SELECT release_version FROM exam_release_head WHERE exam_id=$1',[p.exam.id])).rows[0]?.release_version;
      if(activation==='if-missing'?head!==undefined:head!==expectedRelease) {
        await client.query('ROLLBACK');
        return {examId:p.exam.id,releaseVersion:p.release.version,sha256:packageHash(p),publisher,dryRun,changes:[],unchanged:true,reviewProof:[]};
      }
      for(const media of p.media||[]) await readMediaBytes(media,{mediaRoot});
    }
    // The current publisher requires the review consumer migration, including internal imports.
    await client.query('SELECT content_version_id FROM reviewed_content_version LIMIT 0');
    // Reference-only releases also verify their immutable source bytes before BEGIN. Mutable
    // publication/rights decisions are read again inside the publisher transaction below.
    const verifiedMedia=new Set((p.media||[]).map(m=>m.mediaId+'@'+m.version));
    for(const form of p.forms) for(const member of form.members.filter(m=>m.interaction==='fixed_audio')) {
      const authored=p.sets.find(s=>s.setId===member.setId&&s.version===member.version);
      const set=authored?{exam_id:authored.examId,payload:authored.payload}:(await client.query('SELECT exam_id,payload FROM objective_set WHERE set_id=$1 AND version=$2',[member.setId,member.version])).rows[0];
      if(!set||set.exam_id!==p.exam.id) fail('missing or incompatible exact set: '+member.setId);
      objectiveItems(set.payload,'fixed_audio');
      for(const recording of set.payload.recordings) {
        const identity=recording.mediaId+'@'+recording.mediaVersion;
        if(verifiedMedia.has(identity)) continue;
        const asset=(await client.query('SELECT * FROM exam_media WHERE media_id=$1 AND version=$2',[recording.mediaId,recording.mediaVersion])).rows[0];
        if(!asset||asset.exam_id!==p.exam.id) fail('missing or incompatible exact media: '+identity);
        await readMediaBytes(asset,{mediaRoot});verifiedMedia.add(identity);
      }
    }
    if(!begun) {
      await client.query('BEGIN');begun=true;
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,7351))",[p.exam.id]);
    }
    const exam=(await client.query('SELECT * FROM exam_package WHERE exam_id=$1',[p.exam.id])).rows[0];
    if(exam && exam.exam_language!==p.exam.language) fail('exam language is immutable');
    if(!exam) plan('add exam '+p.exam.id,'INSERT INTO exam_package(exam_id,exam,level,exam_language,blueprint_version) VALUES($1,$2,$3,$4,$5)',
      [p.exam.id,p.exam.title,p.exam.levelModel.levels?.join('–')||(p.exam.levelModel.type==='ielts-band-scale'?'Academic':p.exam.levelModel.type),p.exam.language,p.blueprint.version]);
    const blueprintHash=packageHash({exam:p.exam,blueprint:p.blueprint});
    const blueprint=(await client.query('SELECT sha256 FROM exam_blueprint WHERE exam_id=$1 AND version=$2',[p.exam.id,p.blueprint.version])).rows[0];
    if(blueprint && blueprint.sha256!==blueprintHash) fail('changed blueprint under existing version');
    if(!blueprint) plan('add blueprint '+p.blueprint.version,'INSERT INTO exam_blueprint(exam_id,version,payload,sha256) VALUES($1,$2,$3::jsonb,$4)',[p.exam.id,p.blueprint.version,canonicalJson({exam:p.exam,...p.blueprint}),blueprintHash]);
    const media=new Map();
    for(const m of p.media||[]) {
      const digest=packageHash(m),cv=m.mediaId+'@'+m.version;
      const old=(await client.query(`SELECT m.*,c.content_sha256,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status
        FROM exam_media m JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id)
        WHERE media_id=$1 AND version=$2`,[m.mediaId,m.version])).rows[0];
      if(old&&(old.content_sha256!==digest||old.exam_id!==p.exam.id)) fail('changed media under existing version: '+m.mediaId);
      if(!old) {
        if((await client.query('SELECT 1 FROM content_version WHERE content_version_id=$1',[cv])).rowCount) fail('content identity already belongs to another record: '+cv);
        plan('add media '+cv,`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
          VALUES($1,'media','listening',$2,$3,$4,$5,$6)`,[cv,'content/exams/'+p.exam.id+'/manifest.json#'+cv,m.reviewStatus,m.rightsStatus,digest,p.exam.id]);
        commands.push([`INSERT INTO exam_media(media_id,version,exam_id,path,sha256,byte_length,duration_ms,mime_type,content_version_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[m.mediaId,m.version,p.exam.id,m.path,m.sha256,m.byteLength,m.durationMs,m.mimeType,cv]]);
      }
      media.set(cv,old||{media_id:m.mediaId,version:m.version,exam_id:p.exam.id,path:m.path,sha256:m.sha256,byte_length:m.byteLength,duration_ms:m.durationMs,
        mime_type:m.mimeType,content_version_id:cv,review_status:m.reviewStatus,rights_status:m.rightsStatus});
    }
    const sets=new Map();
    for(const s of p.sets) {
      const digest=packageHash(s);
      const old=(await client.query(`SELECT s.*,c.content_sha256,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status
        FROM objective_set s JOIN reviewed_content_version c ON c.content_version_id=s.content_version_id
        LEFT JOIN content_rights cr ON cr.content_version_id=c.content_version_id WHERE s.set_id=$1 AND s.version=$2`,[s.setId,s.version])).rows[0];
      if(old && (old.content_sha256!==digest || old.exam_id!==p.exam.id)) fail('changed set under existing version: '+s.setId);
      if(old) {sets.set(s.setId+'@'+s.version,old);continue;}
      const cv=s.setId+'@'+s.version;
      if((await client.query('SELECT 1 FROM content_version WHERE content_version_id=$1',[cv])).rowCount)
        fail('content identity already belongs to another record: '+cv);
      plan('add set '+cv,`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
        VALUES($1,'task',$2,$3,$4,$5,$6,$7)`,[cv,s.family,'content/exams/'+p.exam.id+'/manifest.json#'+cv,s.reviewStatus,s.rightsStatus,digest,p.exam.id]);
      commands.push([`INSERT INTO objective_set(set_id,version,exam_id,family,section,part,title,payload,item_count,media_required,content_version_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)`,[s.setId,s.version,p.exam.id,s.family,s.section,s.part,s.title,canonicalJson(s.payload),s.itemCount,s.interaction==='fixed_audio',cv]]);
      commands.push(['INSERT INTO objective_key(set_id,version,answers,explanations) VALUES($1,$2,$3::jsonb,$4::jsonb)',[s.setId,s.version,canonicalJson(s.answers),canonicalJson(s.explanations)]]);
      sets.set(cv,{set_id:s.setId,version:s.version,exam_id:s.examId,family:s.family,section:s.section,part:s.part,payload:s.payload,item_count:s.itemCount,
        review_status:s.reviewStatus,rights_status:s.rightsStatus,media_required:s.interaction==='fixed_audio'});
    }
    const rubrics=new Map(),writingTasks=new Map();
    for(const r of p.rubrics||[]) {
      const cv=r.rubricId+'@'+r.version,digest=packageHash(r);
      const old=(await client.query(`SELECT r.*,c.content_sha256,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM rubric_version r
        JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE rubric_id=$1 AND version=$2`,[r.rubricId,r.version])).rows[0];
      if(old && (old.content_sha256!==digest||old.exam_id!==p.exam.id)) fail('changed rubric under existing version');
      if(!old) {
        plan('add rubric '+cv,`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
          VALUES($1,'rubric','writing',$2,$3,$4,$5,$6)`,[cv,'content/exams/'+p.exam.id+'/writing-manifest.json#'+cv,r.reviewStatus,r.rightsStatus,digest,p.exam.id]);
        commands.push([`INSERT INTO rubric_version(rubric_id,version,family,criteria,max_total,content_version_id,exam_id,policy,feedback_kind)
          VALUES($1,$2,'writing',$3::jsonb,NULL,$4,$5,$6,$7)`,[r.rubricId,r.version,canonicalJson(r.criteria),cv,p.exam.id,r.policy,r.feedbackKind]]);
      }
      rubrics.set(cv,old||{exam_id:r.examId,family:r.family,review_status:r.reviewStatus,rights_status:r.rightsStatus});
    }
    for(const t of p.writingTasks||[]) {
      const cv=t.taskId+'@'+t.version,digest=packageHash(t);
      const r=rubrics.get(t.rubricId+'@'+t.rubricVersion)||(await client.query(`SELECT r.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM rubric_version r JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE rubric_id=$1 AND version=$2`,[t.rubricId,t.rubricVersion])).rows[0];
      if(!r||r.exam_id!==p.exam.id||!['generated','licensed','commissioned'].includes(r.rights_status)) fail('missing or incompatible exact rubric');
      const old=(await client.query(`SELECT t.*,c.content_sha256,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM task_version t
        JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE task_id=$1 AND version=$2`,[t.taskId,t.version])).rows[0];
      if(old && (old.content_sha256!==digest||old.exam_id!==p.exam.id)) fail('changed writing task under existing version');
      if(!old) {
        plan('add writing task '+cv,`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
          VALUES($1,'task','writing',$2,$3,$4,$5,$6)`,[cv,'content/exams/'+p.exam.id+'/writing-manifest.json#'+cv,t.reviewStatus,t.rightsStatus,digest,p.exam.id]);
        commands.push([`INSERT INTO task_version(task_id,version,family,register,topic,situation,adressat,leitpunkte,rubric_id,rubric_version,content_version_id,exam_id,section)
          VALUES($1,$2,'writing',$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12)`,[t.taskId,t.version,t.register,t.topic,t.situation,t.adressat,canonicalJson(t.leitpunkte),t.rubricId,t.rubricVersion,cv,t.examId,t.section]]);
      }
      writingTasks.set(cv,old||{exam_id:t.examId,family:t.family,section:t.section,review_status:t.reviewStatus,rights_status:t.rightsStatus,rubric_id:t.rubricId,rubric_version:t.rubricVersion});
    }
    for(const f of p.forms) {
      const formHash=packageHash({blueprintVersion:p.blueprint.version,form:f});
      const old=(await client.query('SELECT sha256 FROM exam_form WHERE exam_id=$1 AND form_id=$2 AND version=$3',[p.exam.id,f.id,f.version])).rows[0];
      if(old && old.sha256!==formHash) fail('changed form under existing version: '+f.id);
      const coverage=new Map();
      const formMedia=new Set();
      const largestResponses=[];
      const resolvedMembers=[];
      for(const [i,m] of f.members.entries()) {
        const key=m.setId+'@'+m.version;
        let set=sets.get(key);
        if(!set) set=(await client.query(`SELECT s.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status
          FROM objective_set s JOIN reviewed_content_version c ON c.content_version_id=s.content_version_id
          LEFT JOIN content_rights cr ON cr.content_version_id=c.content_version_id WHERE s.set_id=$1 AND s.version=$2`,[m.setId,m.version])).rows[0];
        if(!set || set.exam_id!==p.exam.id || set.media_required!==(m.interaction==='fixed_audio') || set.item_count!==m.itemCount || !f.sections.includes(set.section)) fail('missing or incompatible exact set: '+key);
        resolvedMembers.push(set);
        const section=p.blueprint.sections.find(s=>s.id===set.section);
        const part=section?.parts.find(x=>x.family===set.family);
        if(!part || part.itemCount!==set.item_count || part.interaction!==m.interaction || part.mediaRequired!==set.media_required) fail('set/blueprint mismatch: '+key);
        const publicItems=objectiveItems(set.payload,m.interaction);
        if(publicItems.length!==m.itemCount) fail('payload count mismatch: '+key);
        if(m.interaction==='fixed_audio') {
          validatePlayback(part,p.exam.id);
          for(const recording of set.payload.recordings) {
            const identity=recording.mediaId+'@'+recording.mediaVersion;
            if(formMedia.has(identity)) fail('repeated media in form: '+identity);
            formMedia.add(identity);
            let asset=media.get(identity);
            if(!asset) {
              asset=(await client.query(`SELECT m.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status
                FROM exam_media m JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id)
                WHERE media_id=$1 AND version=$2`,[recording.mediaId,recording.mediaVersion])).rows[0];
              if(asset) media.set(identity,asset);
            }
            if(!asset||asset.exam_id!==p.exam.id||!['generated','licensed','commissioned'].includes(asset.rights_status)) fail('missing or incompatible exact media: '+identity);
            if(p.release.state==='available'&&asset.review_status!=='approved') fail('media release needs exact qualified review: '+identity);
          }
        }
        for(const item of publicItems) {
          const answer=[null,...item.options].reduce((longest,value)=>Buffer.byteLength(JSON.stringify(value),'utf8')>Buffer.byteLength(JSON.stringify(longest),'utf8')?value:longest,null);
          largestResponses.push({setId:m.setId,version:m.version,itemId:item.id,answer});
        }
        const authored=p.sets.find(s=>s.setId===m.setId&&s.version===m.version);
        const answerKey=authored?.answers ?? (await client.query('SELECT answers FROM objective_key WHERE set_id=$1 AND version=$2',[m.setId,m.version])).rows[0]?.answers;
        if(!answerKey || Object.keys(answerKey).length!==publicItems.length || publicItems.some(item=>!item.options.includes(answerKey[item.id])))
          fail('invalid exact answer key: '+key);
        if(!['generated','licensed','commissioned'].includes(set.rights_status)) fail('unresolved rights: '+key);
        if(p.release.state==='available' && set.review_status!=='approved') fail('release needs exact qualified review: '+key);
        coverage.set(set.section+':'+set.family,(coverage.get(set.section+':'+set.family)||0)+1);
        if(!old) commands.push([`INSERT INTO exam_form_member(exam_id,form_id,form_version,position,set_id,set_version,interaction,item_count)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[p.exam.id,f.id,f.version,i,m.setId,m.version,m.interaction,m.itemCount]]);
      }
      if(f.scope==='complete_supported_written') validateCompleteMembers(p.exam.id,p.blueprint,f,resolvedMembers);
      for(const choice of f.writingChoices||[]) {
        let family;
        for(const o of choice.options) {
          const t=writingTasks.get(o.taskId+'@'+o.taskVersion)||(await client.query(`SELECT t.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM task_version t JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE task_id=$1 AND version=$2`,[o.taskId,o.taskVersion])).rows[0];
          const part=p.blueprint.sections.find(x=>x.id===choice.section)?.parts.find(x=>x.family===t?.family);
          if(!t||t.exam_id!==p.exam.id||t.section!==choice.section||part?.interaction!=='writing_choice'||!['generated','licensed','commissioned'].includes(t.rights_status)) fail('missing or incompatible writing choice');
          const r=rubrics.get(t.rubric_id+'@'+t.rubric_version)||(await client.query(`SELECT r.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM rubric_version r JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE rubric_id=$1 AND version=$2`,[t.rubric_id,t.rubric_version])).rows[0];
          if(!r||r.exam_id!==p.exam.id||!['generated','licensed','commissioned'].includes(r.rights_status)) fail('incompatible choice rubric');
          if(p.release.state==='available'&&(t.review_status!=='approved'||r.review_status!=='approved')) fail('writing needs qualified review');
          family=t.family;
        }
        coverage.set(choice.section+':'+family,(coverage.get(choice.section+':'+family)||0)+1);
      }
      for(const binding of f.writingTask?[f.writingTask]:f.writingTasks??[]) {
        const t=writingTasks.get(binding.taskId+'@'+binding.taskVersion)||(await client.query(`SELECT t.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM task_version t JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE task_id=$1 AND version=$2`,[binding.taskId,binding.taskVersion])).rows[0];
        if(!t||t.exam_id!==p.exam.id||t.family!=='writing'||t.section!==binding.section||(f.writingTask&&(t.rubric_id!=='writing.telc-b1'||t.rubric_version!=='v1'))||!['generated','licensed','commissioned'].includes(t.rights_status)) fail('missing or incompatible assigned writing');
        const r=rubrics.get(t.rubric_id+'@'+t.rubric_version)||(await client.query(`SELECT r.*,c.review_status,COALESCE(cr.basis,c.rights_status) AS rights_status FROM rubric_version r JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE rubric_id=$1 AND version=$2`,[t.rubric_id,t.rubric_version])).rows[0];
        if(!r||r.exam_id!==p.exam.id||r.family!=='writing'||!['generated','licensed','commissioned'].includes(r.rights_status)) fail('incompatible assigned rubric');
        if(p.release.state==='available'&&(t.review_status!=='approved'||r.review_status!=='approved')) fail('writing needs qualified review');
        coverage.set(binding.section+':writing',(coverage.get(binding.section+':writing')||0)+1);
      }
      // A section label means every part of that declared section, exactly once.
      for(const id of f.sections) for(const part of p.blueprint.sections.find(s=>s.id===id).parts)
        if(coverage.get(id+':'+part.family)!==(part.family==='writing'&&f.writingTasks?part.itemCount:1)) fail('incomplete or repeated section coverage: '+id+'/'+part.family);
      const largestSave={expectedRevision:2147483646,eventId:'00000000-0000-4000-8000-000000000000',responses:largestResponses,position:{member:f.members.length-1,item:99}};
      if(Buffer.byteLength(JSON.stringify(largestSave),'utf8')>BODY_LIMIT_BYTES) fail('form exceeds saved response byte limit');
      if(!old) {
        changes.push('add form '+f.id+'@'+f.version);
        // Insert the form before its already planned members, all after blueprint/set commands.
        const firstMember=commands.findIndex(([sql,args])=>sql.startsWith('INSERT INTO exam_form_member')&&args[1]===f.id&&args[2]===f.version);
        commands.splice(firstMember<0?commands.length:firstMember,0,['INSERT INTO exam_form(exam_id,form_id,version,blueprint_version,payload,sha256) VALUES($1,$2,$3,$4,$5::jsonb,$6)',
          [p.exam.id,f.id,f.version,p.blueprint.version,canonicalJson(f),formHash]]);
      }
    }
    for(const version of p.release.resumeBlockedReleases) {
      if(version===p.release.version) continue;
      if(!(await client.query('SELECT 1 FROM exam_release WHERE exam_id=$1 AND version=$2',[p.exam.id,version])).rowCount) fail('unknown blocked release: '+version);
    }
    const digest=packageHash(p);
    const release=(await client.query('SELECT sha256 FROM exam_release WHERE exam_id=$1 AND version=$2',[p.exam.id,p.release.version])).rows[0];
    if(release && release.sha256!==digest) fail('changed release under existing version');
    if(!release) {
      // Store only public source metadata in tables granted to the learner role.
      const publicManifest={...p,sets:p.sets.map(({answers,explanations,...rest})=>rest)};
      if(p.media!==undefined) publicManifest.media=p.media.map(({path,...rest})=>rest);
      plan('add release '+p.release.version,'INSERT INTO exam_release(exam_id,version,blueprint_version,state,manifest,sha256,publisher) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7)',
        [p.exam.id,p.release.version,p.blueprint.version,p.release.state,canonicalJson(publicManifest),digest,publisher]);
      for(const f of p.forms) commands.push(['INSERT INTO exam_release_form(exam_id,release_version,form_id,form_version) VALUES($1,$2,$3,$4)',[p.exam.id,p.release.version,f.id,f.version]]);
    }
    if(activation==='if-missing' || (!release && activation==='new-release'))
      plan('activate release '+p.release.version,'INSERT INTO exam_release_head(exam_id,release_version) VALUES($1,$2) ON CONFLICT(exam_id) '
        +(activation==='if-missing'?'DO NOTHING':'DO UPDATE SET release_version=excluded.release_version'),[p.exam.id,p.release.version]);
    if(activation==='if-current')
      plan('activate release '+p.release.version,'UPDATE exam_release_head SET release_version=$2 WHERE exam_id=$1 AND release_version=$3',[p.exam.id,p.release.version,expectedRelease]);
    const reviewProof=[];
    if(p.release.state==='available') {
      // Public publication follows an internal import and exact named/baseline review. New
      // raw-approved manifest flags cannot make a just-created identity eligible.
      for(const f of p.forms) {
        const allowed=(await client.query('SELECT form_review_allowed($1,$2,$3,true) AS allowed',[p.exam.id,f.id,f.version])).rows[0].allowed;
        if(!allowed) fail('release needs effective exact form/member review: '+f.id);
        const formats=(await client.query(`SELECT 'form' AS kind,$2::text AS subject_id,$3::text AS version,* FROM effective_format_review($1,'form',$2,$3)
          UNION ALL SELECT 'blueprint',$1,$4,* FROM effective_format_review($1,'blueprint',$1,$4)`,[p.exam.id,f.id,f.version,p.blueprint.version])).rows;
        const contents=(await client.query(`WITH members AS (
          SELECT s.* FROM exam_form_member m JOIN objective_set s ON s.set_id=m.set_id AND s.version=m.set_version AND s.exam_id=m.exam_id
          WHERE m.exam_id=$1 AND m.form_id=$2 AND m.form_version=$3
        ), tasks AS (
          SELECT t.* FROM exam_form f CROSS JOIN LATERAL (
            SELECT o.value AS ref FROM jsonb_array_elements(coalesce(f.payload->'writingChoices','[]'::jsonb)) g CROSS JOIN LATERAL jsonb_array_elements(g->'options') o
            UNION ALL SELECT f.payload->'writingTask' WHERE jsonb_typeof(f.payload->'writingTask')='object'
          ) refs JOIN task_version t ON t.task_id=refs.ref->>'taskId' AND t.version=refs.ref->>'taskVersion' AND t.exam_id=f.exam_id
          WHERE f.exam_id=$1 AND f.form_id=$2 AND f.version=$3
        ), ids AS (
          SELECT content_version_id FROM members UNION SELECT content_version_id FROM tasks
          UNION SELECT r.content_version_id FROM tasks t JOIN rubric_version r ON r.rubric_id=t.rubric_id AND r.version=t.rubric_version AND r.exam_id=t.exam_id
          UNION SELECT a.content_version_id FROM members s CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.payload->'recordings','[]'::jsonb)) rec
           JOIN exam_media a ON a.media_id=rec->>'mediaId' AND a.version=rec->>'mediaVersion' AND a.exam_id=s.exam_id
        ) SELECT 'content' AS kind,c.content_version_id AS subject_id,'' AS version,c.content_sha256 AS sha256,r.*
          FROM ids JOIN content_version c USING(content_version_id) CROSS JOIN LATERAL effective_content_review(c.content_version_id) r ORDER BY c.content_version_id`,[p.exam.id,f.id,f.version])).rows;
        reviewProof.push({formId:f.id,formVersion:f.version,blueprintSha256:blueprintHash,formSha256:packageHash({blueprintVersion:p.blueprint.version,form:f}),subjects:[...formats,...contents]});
      }
    }
    if(!dryRun) for(const [sql,args] of commands) await client.query(sql,args);
    await client.query(dryRun?'ROLLBACK':'COMMIT');
    return {examId:p.exam.id,releaseVersion:p.release.version,sha256:digest,publisher,dryRun,changes,unchanged:changes.length===0,reviewProof};
  } catch(e) {if(begun) await client.query('ROLLBACK').catch(()=>{});throw e;} finally {client.release();}
}

/** Disposable/historical fixtures retain v1. Persistent runtime initialization opts into listening. */
export async function importDefaultPackage(pool,{initializeListening=false}={}) {
  const input=JSON.parse(await readFile(new URL('../../content/exams/telc-deutsch-b1/manifest.json',import.meta.url),'utf8'));
  if(initializeListening) {
    // A failed listening import leaves no head, so the next initialization can retry.
    await importPackage(pool,input,{publisher:'bundled-telc-source',activation:'none'});
    const listening=JSON.parse(await readFile(new URL('../../content/exams/telc-deutsch-b1/listening-package.json',import.meta.url),'utf8'));
    return importPackage(pool,listening,{publisher:'bundled-telc-source',activation:'if-missing'});
  }
  return importPackage(pool,input,{publisher:'bundled-telc-source'});
}

/** Persistent runtime initialization for the bundled DTZ listening + complete written package. */
export async function importBundledDtzPackage(pool) {
  const dtz=JSON.parse(await readFile(new URL('../../content/exams/dtz-a2-b1/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,dtz,{publisher:'bundled-dtz-source',activation:'if-missing'});
}

/** Persistent runtime initialization for the bundled Goethe-Zertifikat B1 complete written package (LV + HV + SA). */
export async function importBundledGoetheB1Package(pool) {
  const goethe=JSON.parse(await readFile(new URL('../../content/exams/goethe-zertifikat-b1/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,goethe,{publisher:'bundled-goethe-b1-source',activation:'if-missing'});
}

/** Persistent runtime initialization for the bundled telc Deutsch B2 complete written package (LV + SB + HV + SA). */
export async function importBundledTelcB2Package(pool) {
  const telcB2=JSON.parse(await readFile(new URL('../../content/exams/telc-deutsch-b2/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,telcB2,{publisher:'bundled-telc-b2-source',activation:'if-missing'});
}

/** Persistent runtime initialization for the bundled Goethe-Zertifikat B2 complete written package (LV + HV + SA). */
export async function importBundledGoetheB2Package(pool) {
  const original=JSON.parse(await readFile(new URL('../../content/exams/goethe-zertifikat-b2/releases/complete-v4.json',import.meta.url),'utf8'));
  await importPackage(pool,original,{publisher:'bundled-goethe-b2-source',activation:'if-missing'});
  const goetheB2=JSON.parse(await readFile(new URL('../../content/exams/goethe-zertifikat-b2/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,goetheB2,{publisher:'bundled-goethe-b2-source',activation:'if-current',expectedRelease:'v4'});
}

/** Retain original IELTS identities and upgrade only its original internal head. */
export async function importBundledIeltsPackage(pool) {
  // Retain the exact v1 content and audio for existing immutable attempts and receipts.
  const original=JSON.parse(await readFile(new URL('../../content/exams/ielts-academic/releases/v1.json',import.meta.url),'utf8'));
  await importPackage(pool,original,{publisher:'bundled-ielts-academic-source',activation:'if-missing'});
  const ielts=JSON.parse(await readFile(new URL('../../content/exams/ielts-academic/manifest.json',import.meta.url),'utf8'));
  return importPackage(pool,ielts,{publisher:'bundled-ielts-academic-source',activation:'if-current',expectedRelease:'v1'});
}

/** Reference-only v5 available release derived from the approved bundled DTZ v4 package. */
export function buildBundledDtzAvailablePackage(dtz) {
  return {
    ...structuredClone(dtz),
    release:{version:'v5',state:'available',resumeBlockedReleases:[]},
    sets:[],media:[],writingTasks:[],rubrics:[],
  };
}

/** Promote bundled DTZ from v4 (internal) to v5 (available) once all v4 subjects have named approvals. */
export async function promoteBundledDtzAvailable(pool) {
  const head=(await pool.query("SELECT release_version FROM exam_release_head WHERE exam_id='dtz-a2-b1'")).rows[0]?.release_version;
  if(head!=='v4') return {examId:'dtz-a2-b1',releaseVersion:head??null,unchanged:true};
  const dtz=JSON.parse(await readFile(new URL('../../content/exams/dtz-a2-b1/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,buildBundledDtzAvailablePackage(dtz),{publisher:'bundled-dtz-source',activation:'new-release'});
}

/** Reference-only v3 available release derived from the approved bundled Goethe-Zertifikat B1 v2 package. */
export function buildBundledGoetheB1AvailablePackage(goethe) {
  return {
    ...structuredClone(goethe),
    release:{version:'v3',state:'available',resumeBlockedReleases:[]},
    sets:[],media:[],writingTasks:[],rubrics:[],
  };
}

/** Promote bundled Goethe-Zertifikat B1 from v2 (internal) to v3 (available) once all v2 subjects have named approvals. */
export async function promoteBundledGoetheB1Available(pool) {
  const head=(await pool.query("SELECT release_version FROM exam_release_head WHERE exam_id='goethe-zertifikat-b1'")).rows[0]?.release_version;
  if(head!=='v2') return {examId:'goethe-zertifikat-b1',releaseVersion:head??null,unchanged:true};
  const goethe=JSON.parse(await readFile(new URL('../../content/exams/goethe-zertifikat-b1/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,buildBundledGoetheB1AvailablePackage(goethe),{publisher:'bundled-goethe-b1-source',activation:'new-release'});
}

/** Reference-only v3 available release derived from the approved bundled telc Deutsch B2 v2 package. */
export function buildBundledTelcB2AvailablePackage(telcB2) {
  return {
    ...structuredClone(telcB2),
    release:{version:'v3',state:'available',resumeBlockedReleases:[]},
    sets:[],media:[],writingTasks:[],rubrics:[],
  };
}

/** Promote bundled telc Deutsch B2 from v2 (internal) to v3 (available) once all v2 subjects have named approvals. */
export async function promoteBundledTelcB2Available(pool) {
  const head=(await pool.query("SELECT release_version FROM exam_release_head WHERE exam_id='telc-deutsch-b2'")).rows[0]?.release_version;
  if(head!=='v2') return {examId:'telc-deutsch-b2',releaseVersion:head??null,unchanged:true};
  const telcB2=JSON.parse(await readFile(new URL('../../content/exams/telc-deutsch-b2/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,buildBundledTelcB2AvailablePackage(telcB2),{publisher:'bundled-telc-b2-source',activation:'new-release'});
}

/** Reference-only publication; all reviewed content and format identities stay unchanged. */
export function buildApprovedExamAvailablePackage(source,version) {
  const expected={'goethe-zertifikat-b2':['v6','v7'],'ielts-academic':['v2','v3']}[source.exam.id];
  if(!expected||source.release.version!==expected[0]||version!==expected[1])throw new Error('invalid_approved_release');
  return {...structuredClone(source),release:{version,state:'available',resumeBlockedReleases:[]},sets:[],media:[],writingTasks:[],rubrics:[]};
}

export async function promoteBundledGoetheB2Available(pool) {
  const source=JSON.parse(await readFile(new URL('../../content/exams/goethe-zertifikat-b2/listening-package.json',import.meta.url),'utf8'));
  return importPackage(pool,buildApprovedExamAvailablePackage(source,'v7'),{publisher:'bundled-goethe-b2-approved',activation:'if-current',expectedRelease:'v6'});
}

export async function promoteBundledIeltsAvailable(pool) {
  const source=JSON.parse(await readFile(new URL('../../content/exams/ielts-academic/manifest.json',import.meta.url),'utf8'));
  return importPackage(pool,buildApprovedExamAvailablePackage(source,'v3'),{publisher:'bundled-ielts-approved',activation:'if-current',expectedRelease:'v2'});
}
