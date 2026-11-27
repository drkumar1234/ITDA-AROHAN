const legacyPages = {"home":"index.html","programmes":"programmes.html","administration":"administration.html","faculty":"faculty.html","attendance":"students-corner.html","students-corner":"students-corner.html","gallery":"gallery.html","login":"login.html"};
const previousPage = location.hash.slice(1);
if (document.querySelector('#home') && Object.hasOwn(legacyPages, previousPage) && previousPage !== 'home') {
  location.replace(legacyPages[previousPage]);
}

const enrolment = document.querySelector('#enrolment');
if (enrolment) {
  const birth = enrolment.querySelector('#birth');
  const today = new Date();
  const pad = value => String(value).padStart(2, '0');
  birth.max = [today.getFullYear(), pad(today.getMonth() + 1), pad(today.getDate())].join('-');
  const status = document.querySelector('#enrolResult');
  const submit = document.querySelector('#submitEnrolment');
  const download = document.querySelector('#downloadReceipt');
  const fields = [...enrolment.querySelectorAll('input, select')];
  const sent = ['course','surname','givenName','father','mother','birth','qualification','village','mandal','district','email','contact'];
  let reference;
  let previous;
  let pdf;
  function downloadPdf() {
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AAROHAN-enrolment-' + reference + '.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  download.addEventListener('click', downloadPdf);
  enrolment.addEventListener('submit', event => event.preventDefault());
  submit.addEventListener('click', async () => {
    if (!enrolment.reportValidity()) return;
    const data = Object.fromEntries(sent.map(id => [id,document.getElementById(id).value.trim()]));
    data.centre = document.querySelector('#enrolCentre').value;
    submit.disabled = true;
    fields.forEach(field => { field.disabled = true; });
    status.textContent = 'Submitting application…';
    const images = {};
    let result;
    try {
      for (const [key,path] of Object.entries({itdaLogo:'/images/itda-paderu-logo.jpg',arohanLogo:'/images/arohan-logo.png'})) {
        try {
          const logo = await fetch(path);
          if (!logo.ok) throw new Error('Logo unavailable');
          images[key] = await createImageBitmap(await logo.blob());
        } catch {
          throw new Error('The PDF logos could not be loaded. Please try again.');
        }
      }
      data.attachments = {};
      for (const id of ['photo','signature']) {
        const file = enrolment.querySelector('#' + id).files[0];
        if (!file) continue;
        if (file.size > 524288 || !['image/jpeg','image/png'].includes(file.type)) {
          throw new Error((id === 'photo' ? 'Student photo' : 'Signature') + ' must be a JPG or PNG up to 512 KB.');
        }
        try { images[id] = await createImageBitmap(file); } catch {
          throw new Error('The ' + id + ' could not be read. Choose a valid JPG or PNG.');
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        data.attachments[id] = btoa(binary);
      }
      const key = JSON.stringify(data);
      if (key !== previous) reference = crypto.randomUUID();
      previous = key;
      const response = await fetch('/api/enrolments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,id:reference})});
      result = await response.json();
      if (!response.ok) {
        const message = result.error;
        result = null;
        throw new Error(message || 'The application could not be submitted.');
      }
      const aadhaar = enrolment.querySelector('#aadhaar').value;
      pdf = applicationPdf({...data, ...result, aadhaar: aadhaar ? '•••• •••• ' + aadhaar.slice(-4) : '—'},images);
      for (const id of ['aadhaar','photo','signature']) enrolment.querySelector('#' + id).value = '';
      status.textContent = 'Application submitted. Reference ' + result.id + '.';
      download.hidden = false;
      downloadPdf();
    } catch (error) {
      if (result?.id) {
        status.textContent = 'Application submitted. Reference ' + result.id + '. The PDF could not be generated on this device.';
      } else {
        status.textContent = error.message || 'The application could not be submitted. Please try again.';
        submit.disabled = false;
        fields.forEach(field => { field.disabled = false; });
      }
    } finally {
      for (const image of Object.values(images)) image.close();
    }
  });
}

const inbox = document.querySelector('#openApplications');
if (inbox) {
  const status = document.querySelector('#adminStatus');
  const list = document.querySelector('#applications');
  const more = document.querySelector('#moreApplications');
  const centreFilter = document.querySelector('#applicationCentre');
  let next = 0;
  const labels = {id:'Reference',created:'Received',course:'Course',centre:'Centre',state:'State',surname:'Surname',givenName:'Name',father:'Father’s Name',mother:'Mother’s Name',birth:'Date of Birth',qualification:'Qualification',village:'Village',mandal:'Mandal',district:'District',email:'E-mail',contact:'Contact'};

  async function loadApplications() {
    inbox.disabled = true;
    more.disabled = true;
    centreFilter.disabled = true;
    status.textContent = 'Loading applications…';
    try {
      const query = new URLSearchParams({offset:next,centre:centreFilter.value});
      const response = await fetch('/api/admin/enrolments?' + query,{cache:'no-store'});
      if (response.status === 401) document.querySelector('#adminSignIn').hidden = false;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load applications.');
      for (const entry of result.entries) {
        const card = document.createElement('details');
        const title = document.createElement('summary');
        title.textContent = entry.surname + ' ' + entry.givenName + ' · ' + entry.centre;
        const details = document.createElement('dl');
        details.className = 'enrol-summary';
        for (const [key,label] of Object.entries(labels)) {
          const row = document.createElement('div');
          const term = document.createElement('dt');
          const value = document.createElement('dd');
          term.textContent = label;
          value.textContent = entry[key] || '—';
          row.append(term,value);
          details.append(row);
        }
        const approval = document.createElement('p');
        approval.className = 'application-status';
        const announce = document.createElement('span');
        announce.setAttribute('role','status');
        function showApproved(approvedAt) {
          title.textContent = [entry.surname,entry.givenName].filter(Boolean).join(' ') + ' · ' + (approvedAt ? 'Approved' : 'Pending approval');
          approval.textContent = approvedAt
            ? 'Approved on ' + new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(approvedAt)) + ' IST'
            : 'Pending approval';
        }
        showApproved(entry.approvedAt);
        if (entry.batch) {
          for (const [label,field] of [['Batch','batch'],['Roster number','rosterNumber'],['Roster status','rosterStatus'],['Total projects','totalProjects'],['Wadhwani status','wadhwani']]) {
            if (!entry[field]) continue;
            const row=document.createElement('div');
            const term=document.createElement('dt');
            term.textContent=label;
            const value=document.createElement('dd');
            value.textContent=entry[field];
            row.append(term,value);
            details.append(row);
          }
          if (Array.isArray(entry.projects)&&entry.projects.length) {
            const row=document.createElement('div');
            const term=document.createElement('dt');
            term.textContent='Projects';
            const value=document.createElement('dd');
            const projects=document.createElement('ul');
            for (const project of entry.projects) {
              const item=document.createElement('li');
              item.textContent=[project.name,project.status,project.github,project.web].filter(Boolean).join(' · ');
              projects.append(item);
            }
            value.append(projects);
            row.append(term,value);
            details.append(row);
          }
        }
        const removed=entry.rosterStatus?.toUpperCase()==='REMOVED';
        if (removed) {
          title.textContent=entry.givenName+' · Removed in source roster';
          approval.textContent='Removed in source roster';
        }
        card.append(title,approval,details);
        if (!entry.approvedAt && !removed) {
          const approve = document.createElement('button');
          approve.className = 'button purple';
          approve.type = 'button';
          approve.textContent = 'Approve application';
          approve.addEventListener('click', async () => {
            if (!confirm('Approve this enrolment application?')) return;
            approve.disabled = true;
            announce.textContent = 'Saving approval…';
            try {
              const response = await fetch('/api/admin/enrolments/' + encodeURIComponent(entry.id) + '/approve',{method:'POST'});
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || 'Approval could not be saved.');
              showApproved(result.approvedAt);
              announce.textContent = 'Approval saved.';
              approve.hidden = true;
            } catch (error) {
              announce.textContent = error.message;
              approve.disabled = false;
            }
          });
          card.append(approve,announce);
        }
        for (const id of entry.attachmentTypes ?? []) {
          const link = document.createElement('a');
          link.className = 'button purple attachment-link';
          link.href = '/api/admin/enrolment-attachment/' + encodeURIComponent(entry.id) + '/' + id;
          link.textContent = id === 'photo' ? 'Download student photo' : 'Download signature';
          card.append(link);
        }
        list.append(card);
      }
      next = result.next;
      more.hidden = next === null;
      status.textContent = list.childElementCount ? list.childElementCount + ' applications shown for ' + centreFilter.value + '.' : 'No applications received for ' + centreFilter.value + '.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      inbox.disabled = false;
      more.disabled = false;
      centreFilter.disabled = centreFilter.dataset.fixed === 'true';
    }
  }
  function resetApplications() {
    next = 0;
    list.replaceChildren();
    more.hidden = true;
    loadApplications();
  }
  inbox.addEventListener('click', resetApplications);
  centreFilter.addEventListener('change', resetApplications);
  more.addEventListener('click', loadApplications);
}

if (document.querySelector("#demo")) {
  const demo = document.querySelector('#demo');
  const status = document.querySelector('#loginStatus');
  const demoStudentsCorner = document.querySelector('#demoStudentsCorner');
  demo.addEventListener('click', () => {
    const active = demoStudentsCorner.hidden;
    demoStudentsCorner.hidden = !active;
    demo.textContent = active ? 'End demo' : 'Enter demo';
    status.textContent = active ? 'Demo session active.' : 'Open a sample session to explore Students Corner.';
  });
}

if (document.querySelector("#lightbox")) {
  const lightbox = document.querySelector('#lightbox');
  for (const button of document.querySelectorAll('#photos button, .campus-image')) {
    button.addEventListener('click', () => {
      const source = button.querySelector('img');
      const target = lightbox.querySelector('img');
      target.src = source.currentSrc;
      target.alt = source.alt;
      lightbox.querySelector('p').textContent = button.dataset.caption;
      lightbox.showModal();
    });
  }
}

const heroPhoto = document.querySelector('.hero-photo');
const pointerMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
if (heroPhoto) {
  let frame = 0;
  function resetTilt() {
    cancelAnimationFrame(frame);
    heroPhoto.style.removeProperty('--tilt-x');
    heroPhoto.style.removeProperty('--tilt-y');
  }
  heroPhoto.addEventListener('pointermove', event => {
    if (!pointerMotion.matches || event.pointerType === 'touch') return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const {left, top} = heroPhoto.parentElement.getBoundingClientRect();
      const photoLeft = heroPhoto.offsetLeft;
      const photoTop = heroPhoto.offsetTop;
      const x = (event.clientX - left - photoLeft) / heroPhoto.offsetWidth - .5;
      const y = (event.clientY - top - photoTop) / heroPhoto.offsetHeight - .5;
      heroPhoto.style.setProperty('--tilt-x', Math.max(-7, Math.min(7, -y * 14)) + 'deg');
      heroPhoto.style.setProperty('--tilt-y', Math.max(-9, Math.min(9, x * 18)) + 'deg');
    });
  });
  heroPhoto.addEventListener('pointerleave', resetTilt);
  pointerMotion.addEventListener('change', resetTilt);
}
