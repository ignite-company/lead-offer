'use strict';
const { createHash, randomUUID } = require('node:crypto');

const funnelVersion = 'lead_offer_v1';
const labels = {
  project_type: { kitchens_baths:'Kitchens & Baths', full_home_remodels:'Full Home Remodels', roofing:'Roofing', masonry_hardscaping:'Masonry', landscaping:'Landscaping', other_service:'Other' },
  average_job_size: { under_5k:'Under $5k', '5k_15k':'$5k–$15k', '15k_50k':'$15k–$50k', '50k_plus':'$50k+' },
  monthly_revenue: { under_15k:'Under $15k', '15k_30k':'$15k–$30k', '30k_75k':'$30k–$75k', '75k_plus':'$75k+' },
  capacity: { yes:'Yes, ready now', maybe:'Maybe, need details', not_now:'Not right now' }
};
const text = (value,max) => typeof value==='string' ? value.trim().slice(0,max) : '';
const valid = (value,max,min=1) => typeof value==='string' && value.trim().length>=min && value.trim().length<=max;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

module.exports = async function handler(req,res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  const send = (status,body) => res.status(status).json(body);
  if(req.method!=='POST'){
    res.setHeader('Allow','POST');
    return send(405,{error:'Method not allowed'});
  }
  if(!String(req.headers['content-type']||'').includes('application/json')) return send(415,{error:'Use JSON'});
  if(Number(req.headers['content-length']||0)>12000) return send(413,{error:'Request is too large'});
  let data=req.body;
  if(typeof data==='string'){try{data=JSON.parse(data);}catch{return send(400,{error:'Invalid request'});}}
  if(!data||typeof data!=='object'||Array.isArray(data)) return send(400,{error:'Invalid request'});
  if(data.other_field) return send(201,{ok:true});
  if(data.funnel_version!==funnelVersion) return send(400,{error:'Please reload the page and try again'});
  if(!Object.entries(labels).every(([field,choices])=>typeof data[field]==='string'&&Object.hasOwn(choices,data[field]))) return send(400,{error:'Please complete the qualification questions'});
  if(!valid(data.service_area,150,2)) return send(400,{error:'Please enter where you are based and how far you travel'});
  if(!valid(data.name,160)||!valid(data.business_name,150,2)) return send(400,{error:'Please provide valid contact details'});
  if(!valid(data.email,200,5)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) return send(400,{error:'Please use a valid business email'});
  const digits=text(data.phone,30).replace(/\D/g,'');
  const phone=digits.length===11&&digits.startsWith('1')?digits.slice(1):digits;
  if(!/^\d{10}$/.test(phone)) return send(400,{error:'Please use a valid 10-digit US phone number'});
  if(data.consent!==true) return send(400,{error:'Contact permission is required'});

  // Keep this offer separate from the original Ignite funnel's database and workflow.
  const url=process.env.LEAD_OFFER_SUPABASE_URL;
  const key=process.env.LEAD_OFFER_SUPABASE_SECRET_KEY;
  if(!url||!key) return send(503,{error:'Application service unavailable'});
  const isEdit=Boolean(data.submission_id||data.edit_token);
  if(isEdit&&(!uuid.test(data.submission_id||'')||!uuid.test(data.edit_token||''))) return send(400,{error:'Invalid edit session'});
  const id=isEdit?data.submission_id:randomUUID();
  const token=isEdit?data.edit_token:randomUUID();
  const tokenHash=createHash('sha256').update(token).digest('hex');
  const payload={
    name:data.name.trim().replace(/\s+/g,' '),business_name:data.business_name.trim(),
    email:data.email.trim().toLowerCase(),phone:'+1'+phone,
    project_type:data.project_type,service_area:data.service_area.trim(),average_job_size:data.average_job_size,
    monthly_revenue:data.monthly_revenue,capacity:data.capacity,consent:true,
    utm_source:text(data.utm_source,100)||null,utm_medium:text(data.utm_medium,100)||null,utm_campaign:text(data.utm_campaign,100)||null
  };
  try {
    const endpoint=new URL('/rest/v1/lead_offer_applications',url);
    const headers={'Content-Type':'application/json',apikey:key,Prefer:isEdit?'return=representation':'return=minimal'};
    if(!key.startsWith('sb_secret_')) headers.Authorization='Bearer '+key;
    if(isEdit){
      endpoint.searchParams.set('id','eq.'+id);
      endpoint.searchParams.set('edit_token_hash','eq.'+tokenHash);
      endpoint.searchParams.set('select','id');
    }
    const saved=await fetch(endpoint,{
      method:isEdit?'PATCH':'POST',headers,signal:AbortSignal.timeout(8500),
      body:JSON.stringify(isEdit?{...payload,updated_at:new Date().toISOString()}:{...payload,id,edit_token_hash:tokenHash})
    });
    if(!saved.ok){
      console.error('Lead offer storage returned status:',saved.status);
      return send(502,{error:'Unable to save application right now'});
    }
    if(isEdit&&!(await saved.json()).some(row=>row.id===id)) return send(409,{error:'This editing session expired. Please refresh and submit again.'});

    const webhook=process.env.LEAD_OFFER_GHL_WEBHOOK_URL;
    if(webhook){
      const [first_name,...last]=payload.name.split(' ');
      const answers=Object.fromEntries(Object.entries(labels).map(([field,options])=>[field+'_text',options[payload[field]]]));
      try {
        const sent=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(6000),body:JSON.stringify({
          ...payload,...answers,first_name,last_name:last.join(' '),company_name:payload.business_name,
          service_type_text:answers.project_type_text,event_type:isEdit?'application_updated':'application_submitted',
          submission_id:id,source:'Ignite Lead Offer Funnel',funnel_version:funnelVersion,fbclid:text(data.fbclid,500)||null
        })});
        if(!sent.ok) console.error('Lead offer webhook returned status:',sent.status);
      } catch(e){console.error('Lead offer webhook failed:',e?.name);}
    }
    return send(isEdit?200:201,{ok:true,submission_id:id,edit_token:token});
  }catch(e){
    console.error('Lead offer intake failed:',e?.name);
    return send(503,{error:'Unable to save application right now'});
  }
};
