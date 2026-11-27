const course = 'AAROHAN AI Training Programme';
const centres = new Set(['ITDA-Paderu','YTC-Chinthapalli','YTC-Koyyuru','YTC-Araku','YTC-Pedabayalu']);
const fields = ['surname','givenName','father','mother','birth','qualification','village','mandal','district','email','contact'];
const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});

const attachmentTypes = ['photo','signature'];
const maxRequestBytes = 1450000;

function isAdmin(request, env) {
  const email = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  return Boolean(email && email === env.ENROLMENT_ADMIN_EMAIL?.toLowerCase());
}

async function readApplication(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxRequestBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value,{stream:true});
  }
  return body + decoder.decode();
}

function decodeImage(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 699052) return null;
  let bytes;
  try { bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0)); } catch { return null; }
  if (bytes.length > 524288) return null;
  const png = [137,80,78,71,13,10,26,10];
  if (bytes.length > 24 && png.every((byte,index) => bytes[index] === byte)) return {bytes,type:'image/png'};
  if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
      bytes.at(-2) === 255 && bytes.at(-1) === 217) return {bytes,type:'image/jpeg'};
  return null;
}

async function submit(request, env, url, user) {
  if (request.headers.get('Origin') !== url.origin || !request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json({error:'Invalid submission request.'},403);
  }
  const body = await readApplication(request);
  if (body === null) return json({error:'The application is too large.'},413);
  let input;
  try { input = JSON.parse(body); } catch { return json({error:'Invalid application.'},400); }
  if (!input || typeof input !== 'object' || !/^[a-f0-9-]{36}$/.test(input.id) || input.course !== course || !centres.has(input.centre)) {
    return json({error:'Choose a valid course and centre.'},400);
  }
  const data = {course,centre:input.centre,state:'Andhra Pradesh'};
  for (const field of fields) {
    const value = typeof input[field] === 'string' ? input[field].trim() : '';
    if (!value || value.length > 180) return json({error:'Complete all student details using 180 characters or fewer per field.'},400);
    data[field] = value;
  }
  const birth = new Date(data.birth + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.birth) || !Number.isFinite(birth.valueOf()) ||
      birth.toISOString().slice(0,10) !== data.birth || birth > new Date() ||
      !/^[^\s@]+@[^\s@]+$/.test(data.email)) return json({error:'Check the date of birth and email address.'},400);
  const id = input.id;
  const files = [];
  for (const kind of attachmentTypes) {
    const encoded = input.attachments?.[kind];
    if (encoded === undefined) continue;
    const file = decodeImage(encoded);
    if (!file) return json({error:'Photo and signature must be JPG or PNG files up to 512 KB each.'},400);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',file.bytes));
    const digest = Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
    const key = 'enrolments/' + encodeURIComponent(user) + '/' + id + '/' + kind + '-' + digest;
    files.push({kind,key,...file});
  }
  if (files.length) {
    data.attachments = Object.fromEntries(files.map(file=>[file.kind,file.key]));
    await Promise.all(files.map(file=>env.BUCKET.put(file.key,file.bytes,{httpMetadata:{contentType:file.type}})));
  }
  await env.DB.prepare('INSERT INTO enrolments (id, user_id, created_at, data) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
    .bind(id,user,new Date().toISOString(),JSON.stringify(data)).run();
  const row = await env.DB.prepare('SELECT created_at, data FROM enrolments WHERE id = ? AND user_id = ?').bind(id,user).first();
  if (!row || row.data !== JSON.stringify(data)) return json({error:'This reference already belongs to a different application.'},409);
  return json({id, created:row.created_at},201);
}

const documentCategories = new Set(['Attendance','Results','Notices']);

async function centreScope(request,env) {
  if (isAdmin(request,env)) return {superAdmin:true,centre:null};
  const email = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  if (!email) return null;
  const assignment = await env.DB.prepare('SELECT centre FROM centre_admins WHERE email = ?').bind(email).first();
  if (assignment && centres.has(assignment.centre)) return {superAdmin:false,centre:assignment.centre};
  const reviewer = await env.DB.prepare('SELECT centre FROM enrolment_reviewers WHERE email = ?').bind(email).first();
  return reviewer && centres.has(reviewer.centre) ? {superAdmin:false,centre:reviewer.centre,reviewer:true} : null;
}

async function readDocument(request) {
  const max = 2 * 1024 * 1024;
  if (!request.body || Number(request.headers.get('Content-Length')) > max) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.length;
    if (size>max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);
  let cursor=0;
  for (const part of chunks) {
    bytes.set(part,cursor);
    cursor+=part.length;
  }
  return bytes;
}

const profileFields = {"classrooms":["Total Class rooms","number",""],"laptops":["Laptops","number",""],"desktops":["Desktops","number",""],"internet":["Internet","text",""],"digitalBoard":["Digital Board","number",""],"faculty":["Faculty","number","3"],"students":["Students Enrolled","number","30"],"studentStatus":["Current Status of the Students","text","Pursuing"]};

async function listCentreDetails(env) {
  const {results}=await env.DB.prepare('SELECT centre, field, value, record_date FROM centre_details').all();
  return json({entries:results});
}

async function saveCentreDetail(request,env,scope) {
  const bytes=await readDocument(request);
  if (!bytes || bytes.length>4096) return json({error:'Invalid centre details.'},400);
  let input;
  try {input=JSON.parse(new TextDecoder().decode(bytes));} catch {return json({error:'Invalid centre details.'},400);}
  const centre=scope.superAdmin?input?.centre:scope.centre;
  const field=input?.field;
  if (!centres.has(centre)||typeof field!=='string'||!Object.hasOwn(profileFields,field)||typeof input.value!=='string') {
    return json({error:'Choose a valid centre and field.'},400);
  }
  const value=input.value.trim();
  const [label,type]=profileFields[field];
  if (!value || value.length>120 || (type==='number'&&!/^(0|[1-9][0-9]{0,6})$/.test(value))) {
    return json({error:label+' requires '+(type==='number'?'a whole number from 0 to 9,999,999.':'text up to 120 characters.')},400);
  }
  const date=input.date??'';
  if (typeof date!=='string' || (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date))) {
    return json({error:'Choose a valid record date.'},400);
  }
  await env.DB.prepare('INSERT INTO centre_details (centre,field,value,updated_at,record_date) VALUES (?,?,?,?,?) ON CONFLICT(centre,field) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,record_date=excluded.record_date')
    .bind(centre,field,value,new Date().toISOString(),date||null).run();
  return json({centre,field,value,record_date:date||null});
}

async function centreAdminApi(request,env,url) {
  const scope=await centreScope(request,env);
  if (!scope) return json({error:'This account has no assigned centre administration access.'},403);
  const {pathname}=url;
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) return json({error:'Invalid request origin.'},403);
  if (pathname === '/api/centre-admin/session' && request.method === 'GET') return json(scope);
  if (scope.reviewer) return json({error:'Centre administrator access is required.'},403);
  if (pathname === '/api/centre-admin/details' && request.method === 'PUT') return await saveCentreDetail(request,env,scope);

  if (pathname === '/api/centre-admin/reviewers' && !scope.superAdmin) {
    if (request.method==='GET') {
      const {results}=await env.DB.prepare('SELECT email FROM enrolment_reviewers WHERE centre=? ORDER BY email').bind(scope.centre).all();
      return json({entries:results});
    }
    if (request.method==='POST' || request.method==='DELETE') {
      const bytes=await readDocument(request);
      if (!bytes || bytes.length>4096) return json({error:'Invalid reviewer request.'},400);
      let input;
      try {input=JSON.parse(new TextDecoder().decode(bytes));} catch {return json({error:'Invalid reviewer request.'},400);}
      const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254) return json({error:'Enter a valid account email.'},400);
      if (request.method==='DELETE') {
        await env.DB.prepare('DELETE FROM enrolment_reviewers WHERE email=? AND centre=?').bind(email,scope.centre).run();
        return json({ok:true});
      }
      const admin=await env.DB.prepare('SELECT centre FROM centre_admins WHERE email=?').bind(email).first();
      if (admin) return json({error:'This account already has a centre administrator assignment.'},409);
      await env.DB.prepare('INSERT INTO enrolment_reviewers (email,centre) VALUES (?,?) ON CONFLICT(email) DO NOTHING').bind(email,scope.centre).run();
      const current=await env.DB.prepare('SELECT centre FROM enrolment_reviewers WHERE email=?').bind(email).first();
      if (current?.centre!==scope.centre) return json({error:'This account already has a reviewer assignment.'},409);
      return json({ok:true},201);
    }
  }

  if (pathname === '/api/centre-admin/assignments') {
    if (!scope.superAdmin) return json({error:'Super Admin access is required.'},403);
    if (request.method==='GET') {
      const {results}=await env.DB.prepare('SELECT email, centre FROM centre_admins ORDER BY centre, email').all();
      return json({entries:results});
    }
    if (request.method==='POST' || request.method==='DELETE') {
      const bytes=await readDocument(request);
      if (!bytes || bytes.length>4096) return json({error:'Invalid assignment request.'},400);
      let input;
      try { input=JSON.parse(new TextDecoder().decode(bytes)); } catch { return json({error:'Invalid assignment request.'},400); }
      const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254) return json({error:'Enter a valid account email.'},400);
      if (request.method==='DELETE') {
        await env.DB.prepare('DELETE FROM centre_admins WHERE email = ?').bind(email).run();
        return json({ok:true});
      }
      if (!centres.has(input.centre)) return json({error:'Choose a valid centre.'},400);
      await env.DB.prepare('INSERT INTO centre_admins (email,centre) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET centre=excluded.centre').bind(email,input.centre).run();
      return json({ok:true},201);
    }
  }
  if (pathname === '/api/centre-admin/documents') {
    if (request.method==='GET') {
      const centre=scope.superAdmin?(url.searchParams.get('centre')||null):scope.centre;
      if (centre && !centres.has(centre)) return json({error:'Choose a valid centre.'},400);
      const before=url.searchParams.get('before')||'';
      if (before && !/^[a-f0-9-]{36}$/.test(before)) return json({error:'Invalid page.'},400);
      const cursor=before?await env.DB.prepare('SELECT created_at FROM centre_documents WHERE id=?').bind(before).first():null;
      const {results}=await env.DB.prepare('SELECT id,centre,category,title,report_date,extension FROM centre_documents WHERE (? IS NULL OR centre=?) AND (? IS NULL OR (created_at,id)<(?,?)) ORDER BY created_at DESC,id DESC LIMIT 26')
        .bind(centre,centre,cursor?.created_at??null,cursor?.created_at??null,before).all();
      return json({entries:results.slice(0,25),next:results.length>25?results[24].id:null});
    }
    if (request.method==='POST') {
      let input;
      try { input=JSON.parse(decodeURIComponent(request.headers.get('X-Record-Metadata')??'')); }
      catch { return json({error:'Invalid record details.'},400); }
      const centre=scope.superAdmin?input?.centre:scope.centre;
      const title=typeof input?.title==='string'?input.title.trim():'';
      const date=input?.date;
      const day=new Date(date+'T00:00:00Z');
      if (!centres.has(centre)||!documentCategories.has(input?.category)||!title||title.length>120||
          !/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(day.valueOf())||day.toISOString().slice(0,10)!==date) {
        return json({error:'Enter a centre, record type, title and valid date.'},400);
      }
      const bytes=await readDocument(request);
      if (!bytes?.length) return json({error:'Choose a PDF or CSV file up to 2 MB.'},400);
      const extension=input.extension;
      if (extension==='pdf') {
        if (new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-') return json({error:'The file is not a valid PDF.'},400);
      } else if (extension==='csv') {
        try {
          if (bytes.includes(0)||!new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim()) throw new Error();
        } catch {return json({error:'Use a UTF-8 CSV file.'},400);}
      } else return json({error:'Choose a PDF or CSV file.'},400);
      const id=crypto.randomUUID();
      const key='centre-documents/'+id;
      await env.BUCKET.put(key,bytes);
      try {
        await env.DB.prepare('INSERT INTO centre_documents (id,centre,category,title,report_date,extension,created_at) VALUES (?,?,?,?,?,?,?)')
          .bind(id,centre,input.category,title,date,extension,new Date().toISOString()).run();
      } catch (error) {
        await env.BUCKET.delete(key);
        throw error;
      }
      return json({id},201);
    }
  }
  const attachment=pathname.match(/^\/api\/centre-admin\/documents\/([a-f0-9-]{36})$/);
  if (attachment && request.method==='GET') {
    const id=attachment[1];
    const row=await env.DB.prepare('SELECT centre,extension FROM centre_documents WHERE id = ?').bind(id).first();
    if (!row || (!scope.superAdmin && row.centre!==scope.centre)) return json({error:'Record not found.'},404);
    const object=await env.BUCKET.get('centre-documents/'+id);
    if (!object) return json({error:'File not found.'},404);
    return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="centre-record.'+row.extension+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  return json({error:'Page not found.'},404);
}

async function importPaderuRoster(request,env,url,user) {
  if (!isAdmin(request,env)||request.headers.get('Origin')!==url.origin) return json({error:'Super Admin access is required.'},403);
  const bytes=await readDocument(request);
  if (!bytes) return json({error:'The roster exceeds the upload limit.'},413);
  let roster;
  try {roster=JSON.parse(new TextDecoder().decode(bytes));} catch {return json({error:'Invalid roster file.'},400);}
  if (!Array.isArray(roster)||!roster.length||roster.length>100) return json({error:'Include between 1 and 100 students.'},400);
  const batch='AAROHAN Batch 2 · Web Designing · 1–4 pm';
  const seen=new Set();
  const prepared=[];
  const clean=(record,key,limit=180)=>typeof record?.[key]==='string'?record[key].trim().slice(0,limit):'';
  for (const row of roster) {
    const data={centre:'ITDA-Paderu',state:'Andhra Pradesh',course:'AAROHAN Web Designing',batch};
    for (const key of ['rosterNumber','givenName','contact','email','qualification','village','mandal','district','rosterStatus','totalProjects','wadhwani']) data[key]=clean(row,key);
    if (!/^\d{1,6}$/.test(data.rosterNumber)||seen.has(data.rosterNumber)||!data.givenName||
        !['ACTIVE','REMOVED'].includes(data.rosterStatus.toUpperCase())) return json({error:'A roster entry has an invalid number, name or status.'},400);
    seen.add(data.rosterNumber);
    if (Array.isArray(row.projects)) data.projects=row.projects.slice(0,30).map(project=>({
      name:clean(project,'name'),status:clean(project,'status'),github:clean(project,'github',350),web:clean(project,'web',350)
    })).filter(project=>project.name);
    const photo=row.photo===undefined?null:decodeImage(row.photo);
    if (row.photo!==undefined&&!photo) return json({error:'A student photo could not be read.'},400);
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ITDA-Paderu/batch-2/web-designing/'+data.rosterNumber)));
    const hex=Array.from(hash.slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
    const id=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
    prepared.push({id,data,photo});
  }
  let existing=0;
  const inserts=[];
  for (const {id,data,photo} of prepared) {
    const found=await env.DB.prepare("SELECT id FROM enrolments WHERE id=? OR (json_extract(data,'$.centre')=? AND ((?<>'' AND lower(json_extract(data,'$.email'))=lower(?)) OR (?<>'' AND json_extract(data,'$.contact')=? AND lower(trim(coalesce(json_extract(data,'$.surname')||' ','')||json_extract(data,'$.givenName')))=lower(?)))) LIMIT 1")
      .bind(id,data.centre,data.email,data.email,data.contact,data.contact,data.givenName).first();
    if (found) {
      existing++;
      continue;
    }
    if (photo) {
      const key='import/photos/'+id;
      await env.BUCKET.put(key,photo.bytes,{httpMetadata:{contentType:photo.type}});
      data.attachments={photo:key};
    }
    inserts.push(env.DB.prepare('INSERT INTO enrolments (id,user_id,created_at,data) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING')
      .bind(id,user,new Date().toISOString(),JSON.stringify(data)));
  }
  const results=inserts.length?await env.DB.batch(inserts):[];
  const imported=results.reduce((sum,result)=>sum+(result.meta.changes??0),0);
  return json({centre:'ITDA-Paderu',imported,existing:existing+inserts.length-imported},201);
}

export default {async fetch(request,env) {
  const url = new URL(request.url);
  const user = request.headers.get('oai-authenticated-user-id');
  if (url.pathname.startsWith('/api/')) {
    if (!user) return json({error:'Sign in to continue.'},401);
    try {
      if (url.pathname === '/api/centre-details' && request.method === 'GET') return await listCentreDetails(env);
      if (url.pathname.startsWith('/api/centre-admin/')) return await centreAdminApi(request,env,url);
      if (url.pathname === '/api/admin/paderu-roster' && request.method === 'POST') return await importPaderuRoster(request,env,url,user);
      if (url.pathname === '/api/enrolments' && request.method === 'POST') return await submit(request,env,url,user);
      const approval=url.pathname.match(/^\/api\/admin\/enrolments\/([a-f0-9-]{36})\/approve$/);
      if (approval && request.method==='POST') {
        if (request.headers.get('Origin')!==url.origin) return json({error:'Invalid request origin.'},403);
        const scope=await centreScope(request,env);
        if (!scope) return json({error:'Approval access is required.'},403);
        const id=approval[1];
        const candidate=await env.DB.prepare("SELECT json_extract(data,'$.centre') AS centre FROM enrolments WHERE id=?").bind(id).first();
        if (!candidate || (!scope.superAdmin && candidate.centre!==scope.centre)) return json({error:'Application not found.'},404);
        await env.DB.prepare('INSERT INTO enrolment_approvals (enrolment_id,approved_at,approved_by) VALUES (?,?,?) ON CONFLICT(enrolment_id) DO NOTHING').bind(id,new Date().toISOString(),user).run();
        const approved=await env.DB.prepare('SELECT approved_at FROM enrolment_approvals WHERE enrolment_id=?').bind(id).first();
        return json({approvedAt:approved.approved_at});
      }
      if (url.pathname === '/api/admin/enrolments' && request.method === 'GET') {
        const scope=await centreScope(request,env);
        if (!scope) return json({error:'Administration access is required.'},403);
        const offset = Number(url.searchParams.get('offset') ?? '0');
        if (!Number.isSafeInteger(offset) || offset < 0) return json({error:'Invalid page.'},400);
        const selected=scope.superAdmin?(url.searchParams.get('centre')||null):scope.centre;
        if (selected && !centres.has(selected)) return json({error:'Choose a valid centre.'},400);
        const {results} = await env.DB.prepare("SELECT e.id, e.created_at, e.data, a.approved_at FROM enrolments e LEFT JOIN enrolment_approvals a ON a.enrolment_id=e.id WHERE (? IS NULL OR json_extract(e.data, '$.centre') = ?) ORDER BY e.created_at DESC, e.id DESC LIMIT 26 OFFSET ?").bind(selected,selected,offset).all();
        const entries = results.slice(0,25).map(row=>{
          const {attachments,...data} = JSON.parse(row.data);
          return {id:row.id,created:row.created_at,approvedAt:row.approved_at,...data,attachmentTypes:Object.keys(attachments ?? {})};
        });
        return json({entries,next:results.length>25?offset+25:null});
      }
      const attachment = url.pathname.match(/^\/api\/admin\/enrolment-attachment\/([a-f0-9-]{36})\/(photo|signature)$/);
      if (attachment && request.method === 'GET') {
        const scope=await centreScope(request,env);
        if (!scope) return json({error:'Administration access is required.'},403);
        const [,id,kind] = attachment;
        const row = await env.DB.prepare('SELECT data FROM enrolments WHERE id = ?').bind(id).first();
        const data = row && JSON.parse(row.data);
        const key = data && (scope.superAdmin || data.centre === scope.centre) && data.attachments?.[kind];
        const object = key && await env.BUCKET.get(key);
        if (!object) return json({error:'Attachment not found.'},404);
        const ext = object.httpMetadata?.contentType === 'image/png' ? 'png' : 'jpg';
        return new Response(object.body,{headers:{
          'Content-Type':object.httpMetadata?.contentType ?? 'application/octet-stream',
          'Content-Disposition':'attachment; filename="' + kind + '.' + ext + '"',
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
        }});
      }
      return json({error:'Page not found.'},404);
    } catch {
      return json({error:'The enrolment service is temporarily unavailable. Please try again.'},503);
    }
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed',{status:405});
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (path === '/attendance' || path === '/attendance.html') return Response.redirect(new URL('/students-corner',url),302);
  const asset = assets[path] ?? assets[path + '.html'];
  if (!asset) return new Response('Page not found',{status:404});
  return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(asset[1]),value=>value.charCodeAt(0)),{headers:{
    'Content-Type':asset[0],'X-Content-Type-Options':'nosniff',
    'Cache-Control':asset[0].startsWith('image/')?'private, max-age=3600':'no-cache'
  }});
}};
