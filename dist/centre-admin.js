const dashboard=document.querySelector('#centreDashboard');
if (dashboard) {
  const status=document.querySelector('#centreAccessStatus');
  const area=document.querySelector('#centreDashboardContent');
  const upload=document.querySelector('#documentUpload');
  const list=document.querySelector('#centreDocuments');
  const more=document.querySelector('#moreDocuments');
  const uploadStatus=document.querySelector('#documentStatus');
  const listStatus=document.querySelector('#documentListStatus');
  const centre=document.querySelector('#recordCentre');
  let next=null;

  async function api(path, options) {
    const response=await fetch('/api/centre-admin/'+path,{cache:'no-store',...options});
    const data=await response.json();
    if (!response.ok) throw new Error(data.error||'The request could not be completed.');
    return data;
  }

  async function documents(reset) {
    more.disabled=true;
    if (reset) {
      next=null;
      list.replaceChildren();
      more.hidden=true;
    }
    const query=next?'?before='+encodeURIComponent(next):'';
    try {
      const result=await api('documents'+query);
      for(const item of result.entries){
        const row=document.createElement('li');
        const text=document.createElement('span');
        text.textContent=item.category+' · '+item.title+' · '+item.centre+' · '+item.report_date;
        const link=document.createElement('a');
        link.href='/api/centre-admin/documents/'+encodeURIComponent(item.id);
        link.className='admin-download';
        link.textContent='Download '+item.extension.toUpperCase();
        row.append(text,link);
        list.append(row);
      }
      next=result.next;
      more.hidden=!next;
      listStatus.textContent=list.childElementCount?'':'No files uploaded yet.';
    } catch(error) {
      listStatus.textContent=error.message;
    } finally {
      more.disabled=false;
    }
  }

  upload.addEventListener('submit',async event=>{
    event.preventDefault();
    const file=document.querySelector('#recordFile').files[0];
    const extension=file?.name.split('.').at(-1)?.toLowerCase();
    if (!file || file.size>2*1024*1024 || !['pdf','csv'].includes(extension)) {
      uploadStatus.textContent='Choose a PDF or CSV file up to 2 MB.';
      return;
    }
    const button=upload.querySelector('button');
    button.disabled=true;
    uploadStatus.textContent='Uploading…';
    try {
      const metadata={
        centre:centre.value,category:document.querySelector('#recordCategory').value,
        title:document.querySelector('#recordTitle').value,date:document.querySelector('#recordDate').value,extension
      };
      await api('documents',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Record-Metadata':encodeURIComponent(JSON.stringify(metadata))},body:file});
      document.querySelector('#recordFile').value='';
      uploadStatus.textContent=metadata.category+' file uploaded.';
      await documents(true);
    } catch(error) {
      uploadStatus.textContent=error.message;
    } finally {
      button.disabled=false;
    }
  });
  more.addEventListener('click',()=>documents(false));

  const assignment=document.querySelector('#centreAssignment');
  if (assignment) {
    const assignmentStatus=document.querySelector('#assignmentStatus');
    const assignments=document.querySelector('#assignmentList');
    async function loadAssignments() {
      const result=await api('assignments');
      assignments.replaceChildren();
      for (const item of result.entries) {
        const row=document.createElement('li');
        const label=document.createElement('span');
        label.textContent=item.email+' · '+item.centre;
        const button=document.createElement('button');
        button.type='button';
        button.className='secondary-button';
        button.textContent='Remove centre access';
        button.addEventListener('click',async()=>{
          if (!confirm('Remove centre administration access for '+item.email+'?')) return;
          button.disabled=true;
          try {
            await api('assignments',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:item.email})});
            await loadAssignments();
            assignmentStatus.textContent='Centre administration access removed.';
          } catch(error) {
            assignmentStatus.textContent=error.message;
            button.disabled=false;
          }
        });
        row.append(label,button);
        assignments.append(row);
      }
    }
    assignment.addEventListener('submit',async event=>{
      event.preventDefault();
      const button=assignment.querySelector('button');
      const email=document.querySelector('#adminEmail').value.trim();
      const centre=document.querySelector('#assignedCentre').value;
      if (!confirm('Assign '+email+' to '+centre+'? This permits access to that centre’s student applications and files.')) return;
      button.disabled=true;
      try {
        await api('assignments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,centre})});
        assignment.reset();
        await loadAssignments();
        assignmentStatus.textContent='Centre administration access saved.';
      } catch(error) {
        assignmentStatus.textContent=error.message;
      } finally {
        button.disabled=false;
      }
    });
    dashboard.addEventListener('super-ready',()=>loadAssignments().catch(error=>{assignmentStatus.textContent=error.message;}),{once:true});
  }

  function setupReviewers() {
    const panel=document.querySelector('#reviewerPanel');
    if (!panel) return;
    const form=document.querySelector('#reviewerForm');
    const input=document.querySelector('#reviewerEmail');
    const list=document.querySelector('#reviewerList');
    const feedback=document.querySelector('#reviewerStatus');
    const options=(method,email)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
    async function refresh() {
      const {entries}=await api('reviewers');
      list.replaceChildren();
      for(const {email} of entries) {
        const row=document.createElement('li');
        const label=document.createElement('span');
        label.textContent=email;
        const remove=document.createElement('button');
        remove.type='button';
        remove.className='secondary-button';
        remove.textContent='Remove approval access';
        remove.addEventListener('click',async()=>{
          if(!confirm('Remove approval access for '+email+'?')) return;
          remove.disabled=true;
          try {
            await api('reviewers',options('DELETE',email));
            await refresh();
            feedback.textContent='Approval access removed.';
          } catch(error) {
            feedback.textContent=error.message;
            remove.disabled=false;
          }
        });
        row.append(label,remove);
        list.append(row);
      }
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const email=input.value.trim();
      if(!confirm('Allow '+email+' to review student information and approve enrolments for this centre?')) return;
      const button=form.querySelector('button');
      button.disabled=true;
      try {
        await api('reviewers',options('POST',email));
        form.reset();
        await refresh();
        feedback.textContent='Approval access saved.';
      } catch(error) {
        feedback.textContent=error.message;
      } finally {
        button.disabled=false;
      }
    });
    panel.hidden=false;
    refresh().catch(error=>{feedback.textContent=error.message;});
  }

  async function initialise() {
    try {
      const scope=await api('session');
      if (dashboard.dataset.mode==='super'&&!scope.superAdmin) {
        status.textContent='Only the Super Admin can access this dashboard.';
        return;
      }
      if (scope.superAdmin) {
        status.textContent='Super Admin access · all centres';
        dashboard.dispatchEvent(new Event('super-ready'));
      } else {
        centre.value=scope.centre;
        centre.disabled=true;
        const filter=document.querySelector('#applicationCentre');
        filter.value=scope.centre;
        filter.dataset.fixed='true';
        filter.disabled=true;
        status.textContent=(scope.reviewer?'Enrolment reviewer · ':'Centre access · ')+scope.centre;
        if (scope.reviewer) {
          document.querySelector('#centreUploadPanel').hidden=true;
          document.querySelector('#centreFilesPanel').hidden=true;
        } else setupReviewers();
      }
      area.hidden=false;
      if (!scope.reviewer) document.dispatchEvent(new CustomEvent('centre-details-ready',{detail:scope}));
      if(!scope.reviewer) await documents(true);
    } catch(error) {
      status.textContent=error.message;
    }
  }
  initialise();
}


const rosterForm=document.querySelector('#paderuRoster');
if (rosterForm) {
  rosterForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=rosterForm.querySelector('button');
    const status=document.querySelector('#paderuRosterStatus');
    const file=document.querySelector('#paderuRosterFile').files[0];
    if (!file || file.size>2*1024*1024) {
      status.textContent='Choose a prepared roster file up to 2 MB.';
      return;
    }
    button.disabled=true;
    status.textContent='Importing roster…';
    try {
      const response=await fetch('/api/admin/paderu-roster',{method:'POST',headers:{'Content-Type':'application/json'},body:file});
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'The roster could not be imported.');
      status.textContent=result.imported+' added to ITDA-Paderu. '+result.existing+' already present.';
      rosterForm.reset();
    } catch(error) {
      status.textContent=error.message;
    } finally {
      button.disabled=false;
    }
  });
}
