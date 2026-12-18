// SCRUM-20: admin helper for marking cancellation/reschedule dates.
(() => {
  const $=id=>document.getElementById(id);
  const form=$('class-change-form');
  const toggle=()=> {const moving=$('change-status').value==='rescheduled'; $('reschedule-fields').hidden=!moving; $('new-date').required=moving;
    if(!moving) { $('new-date').value=''; $('new-start').value=''; $('new-end').value=''; } };
  $('change-status').addEventListener('change',toggle);toggle();
  function feedback(msg,bad=false) { $('change-message').textContent=msg; $('change-message').style.color=bad?'#b42318':'#1f6b45'; }
  async function refresh() {
    const changes=await api.get('/class-updates');
    $('changes-list').innerHTML=changes.length ? changes.map(c=>`<div style="border-bottom:1px solid #e3e1d8;padding:12px 0">
      <strong>${esc(c.class_type)}</strong> (${esc(c.dojo)})<br>
      <span class="muted">${esc(c.original_date)} · ${esc(c.status)}</span>
      ${c.new_date?`<span class="muted"> → ${esc(c.new_date)}</span>`:''}
      ${c.reason?`<div class="muted">${esc(c.reason)}</div>`:''}
      <button class="btn outline small" type="button" data-remove="${Number(c.id)}">Remove change</button></div>`).join('')
      : '<p class="muted">No class changes recorded.</p>';
  }
  $('changes-list').addEventListener('click',async event=>{
    const button=event.target.closest('[data-remove]');if(!button)return;
    if(!confirm('Remove this class change? The original weekly class will show again.'))return;
    try {await api.del('/class-updates/'+button.dataset.remove);feedback('Change removed.');await refresh();}
    catch(err){feedback(err.message,true);}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();feedback('');const btn=$('save-change');btn.disabled=true;
    const value=k=>form.elements.namedItem(k).value;
    try {
      await api.post('/class-updates',{
        class_id:Number(value('class_id')),original_date:value('original_date'),status:value('status'),
        new_date:value('new_date')||null,new_start_time:value('new_start_time')||null,
        new_end_time:value('new_end_time')||null,reason:value('reason')});
      feedback('Class change saved.');form.reset();toggle();await refresh();
    }catch(err){feedback(err.message,true);}finally{btn.disabled=false;}
  });
  (async()=>{try{
    const classes=await api.get('/class-updates/options');
    $('class-id').innerHTML='<option value="">Choose a class</option>'+classes.map(c=>`<option value="${Number(c.id)}">${esc(c.dojo)} · ${esc(c.name)} · ${esc(c.day_of_week)}</option>`).join('');
    await refresh();
  }catch(err){feedback(err.message,true);}})();
})();
