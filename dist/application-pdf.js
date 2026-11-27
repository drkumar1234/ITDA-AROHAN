function applicationPdf(record, images) {
  const width = 595;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const rows = [
    ['Course', record.course], ['Centre', record.centre],
    ['Surname', record.surname], ['Name', record.givenName],
    ['Father’s Name', record.father], ['Mother’s Name', record.mother],
    ['Date of Birth', record.birth], ['Aadhaar Number', record.aadhaar],
    ['Qualification', record.qualification], ['Village', record.village],
    ['Mandal', record.mandal], ['District', record.district],
    ['State', 'Andhra Pradesh'], ['E-mail', record.email], ['Contact', record.contact]
  ];
  const font = '12px system-ui, sans-serif';
  ctx.font = font;
  function wrap(value, maxWidth) {
    const lines = [];
    let line = '';
    for (const word of String(value ?? '—').split(/\s+/)) {
      const joined = line ? line + ' ' + word : word;
      if (ctx.measureText(joined).width <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (ctx.measureText(line + char).width > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    return [...lines,line];
  }
  const fields = rows.map(([label,value]) => [label,wrap(value,363)]);
  const height = Math.max(842, 350 + fields.reduce((sum,[,lines])=>sum + 12 + 15 * lines.length,0));
  canvas.width = width * 2;
  canvas.height = height * 2;
  ctx.scale(2,2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#341b50';
  ctx.fillRect(0,0,width,11);

  function text(content,x,y,size=12,weight=400,colour='#261a38') {
    ctx.fillStyle = colour;
    ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
    ctx.fillText(content,x,y);
  }
  function imageBox(image,label,x,y,w,h) {
    ctx.fillStyle = '#f6f1f8';
    ctx.fillRect(x,y,w,h);
    if (image) {
      const scale = Math.min((w-8)/image.width,(h-8)/image.height);
      const iw=image.width*scale, ih=image.height*scale;
      ctx.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
    } else {
      text('Not provided',x+9,y+h/2+4,10,400,'#62546c');
    }
    text(label,x,y+h+13,10,600);
  }

  function logo(image,x,y) {
    const scale = Math.min(52/image.width,52/image.height);
    const width=image.width*scale, height=image.height*scale;
    ctx.drawImage(image,x+(52-width)/2,y+(52-height)/2,width,height);
  }
  logo(images.itdaLogo,36,21);
  logo(images.arohanLogo,507,21);
  ctx.textAlign = 'center';
  text('ITDA AROHAN',width/2,52,16,800);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e9e0ed';
  ctx.fillRect(36,82,523,1);
  text('Student Enrol Form',36,134,26,800);
  text('Application number',36,166,11,700);
  text(record.id,36,185,12);
  const submittedAt = new Intl.DateTimeFormat('en-IN', {
    timeZone:'Asia/Kolkata', day:'2-digit', month:'short', year:'numeric',
    hour:'numeric', minute:'2-digit', second:'2-digit', hour12:true
  }).format(new Date(record.created));
  text('Submitted on ' + submittedAt + ' IST',36,208,11,400,'#62546c');
  imageBox(images.photo,'Student photo',453,96,106,110);

  text('Application details',36,242,16,800);
  let y=254;
  for (const [label,lines] of fields) {
    ctx.fillStyle='#e9e0ed';
    ctx.fillRect(36,y,523,1);
    text(label,36,y+18,12,700);
    lines.forEach((line,index)=>text(line,184,y+18+15*index));
    y+=12+15*lines.length;
  }
  imageBox(images.signature,'Signature',415,height-83,144,49);
  const jpeg=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.91).split(',')[1]),value=>value.charCodeAt(0));
  return applicationPdfFile(jpeg,canvas.width,canvas.height,width,height);
}

function applicationPdfFile(jpeg,pixelsWide,pixelsHigh,width,height) {
  const encoder=new TextEncoder();
  const parts=[];
  const offsets=[];
  let length=0;
  function append(value) {
    const bytes=typeof value==='string'?encoder.encode(value):value;
    parts.push(bytes);
    length+=bytes.length;
  }
  function object(number,body) {
    offsets.push(length);
    append(number+' 0 obj\n');
    for(const part of body) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  object(2,['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
  object(3,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /XObject << /PageImage 4 0 R >> >> /Contents 5 0 R >>']);
  object(4,['<< /Type /XObject /Subtype /Image /Width '+pixelsWide+' /Height '+pixelsHigh+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n',jpeg,'\nendstream']);
  const drawing='q '+width+' 0 0 '+height+' 0 0 cm /PageImage Do Q';
  object(5,['<< /Length '+drawing.length+' >>\nstream\n'+drawing+'\nendstream']);
  const xref=length;
  append('xref\n0 6\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')
    +'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
