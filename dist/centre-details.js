const centreProfileFields = {"classrooms":["Total Class rooms","number",""],"laptops":["Laptops","number",""],"desktops":["Desktops","number",""],"internet":["Internet","text",""],"digitalBoard":["Digital Board","number",""],"faculty":["Faculty","number","3"],"students":["Students Enrolled","number","30"],"studentStatus":["Current Status of the Students","text","Pursuing"]};
async function fetchCentreDetails() {
  const response = await fetch('/api/centre-details',{cache:'no-store'});
  if (!response.ok) throw new Error('Centre details are temporarily unavailable.');
  return (await response.json()).entries;
}

const programmeCards = document.querySelectorAll('.centre-card');
if (programmeCards.length) {
  const cards = new Map([...programmeCards].map(card=>[card.querySelector('h3').textContent.trim(),card]));
  fetchCentreDetails().then(entries=>{
    for (const {centre,field,value} of entries) {
      if (!Object.hasOwn(centreProfileFields,field)) continue;
      const slot=cards.get(centre)?.querySelector('[data-centre-field="'+field+'"]');
      if (slot) slot.textContent=value;
    }
  }).catch(()=>{});
}

document.addEventListener('centre-details-ready',async event=>{
  const {superAdmin,centre}=event.detail;
  const editor=document.querySelector('#centreDetailsEditor');
  const select=document.querySelector('#profileCentre');
  const list=document.querySelector('#centreDetailFields');
  const status=document.querySelector('#centreDetailsStatus');
  const centres=[...document.querySelectorAll('#recordCentre option')].filter(option=>option.value);
  if (superAdmin) {
    for(const option of centres) select.append(option.cloneNode(true));
    document.querySelector('#centreDetailsSelect').hidden=false;
  }
  editor.hidden=false;
  status.textContent='Loading centre details…';
  let saved;
  try { saved=await fetchCentreDetails(); } catch(error) {
    status.textContent=error.message;
    return;
  }
  status.textContent='';
  const values=new Map(saved.map(row=>[row.centre+'/'+row.field,row]));
  const tabList=document.querySelector('#centreFieldTabs');
  const keys=Object.keys(centreProfileFields);
  const tabs=new Map();
  let field=keys[0];
  let saving=false;
  function render() {
    const selected=superAdmin?select.value:centre;
    const [label,type,initial]=centreProfileFields[field];
    for(const [key,tab] of tabs) {
      tab.setAttribute('aria-selected',String(key===field));
      tab.tabIndex=key===field?0:-1;
    }
    list.setAttribute('aria-labelledby','centre-field-tab-'+field);
    list.replaceChildren();
    const key=selected+'/'+field;
    const current=values.get(key);
    const title=document.createElement('h3');
    title.textContent=label;
    const form=document.createElement('form');
    form.className='centre-admin-grid centre-tab-form';
    function addInput(name,id,inputType,value) {
      const group=document.createElement('div');
      const label=document.createElement('label');
      label.textContent=name;
      label.htmlFor=id;
      const input=document.createElement('input');
      input.id=id;
      input.type=inputType;
      input.value=value;
      group.append(label,input);
      form.append(group);
      return input;
    }
    const input=addInput(label,'centreFieldValue',type,current?.value??initial);
    input.required=true;
    if(type==='number'){input.min='0';input.max='9999999';input.step='1';}
    else input.maxLength=120;
    const date=addInput('Record date (optional)','centreFieldDate','date',current?.record_date??'');
    const save=document.createElement('button');
    save.className='button purple';
    save.textContent='Save '+label;
    form.append(save);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      saving=true;
      save.disabled=input.disabled=date.disabled=select.disabled=true;
      status.textContent='Saving '+label+'…';
      try {
        const response=await fetch('/api/centre-admin/details',{method:'PUT',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({centre:selected,field,value:input.value,date:date.value})});
        const result=await response.json();
        if(!response.ok) throw new Error(result.error);
        values.set(key,result);
        input.value=result.value;
        date.value=result.record_date??'';
        status.textContent=label+' saved for '+selected+'.';
      } catch(error) {
        status.textContent=error.message||'Could not save this field.';
      } finally {
        saving=false;
        save.disabled=input.disabled=date.disabled=select.disabled=false;
      }
    });
    list.append(title,form);
  }
  function choose(key, focus) {
    if(saving||key===field) return;
    field=key;
    status.textContent='';
    render();
    if(focus) tabs.get(key).focus();
  }
  for(const [key,[label]] of Object.entries(centreProfileFields)) {
    const tab=document.createElement('button');
    tab.type='button';
    tab.id='centre-field-tab-'+key;
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-controls','centreDetailFields');
    tab.textContent=label;
    tab.addEventListener('click',()=>choose(key,false));
    tabs.set(key,tab);
    tabList.append(tab);
  }
  tabList.addEventListener('keydown',event=>{
    const index=keys.indexOf(field);
    const positions={ArrowRight:(index+1)%keys.length,ArrowLeft:(index+keys.length-1)%keys.length,Home:0,End:keys.length-1};
    if(!Object.hasOwn(positions,event.key)) return;
    event.preventDefault();
    choose(keys[positions[event.key]],true);
  });
  select.addEventListener('change',()=>{status.textContent='';render();});
  render();
},{once:true});
