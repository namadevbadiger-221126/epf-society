// Read-only list of unresolved records already present in the portal.
// Source workbooks outside the portal cannot be assessed by this list.
// Compare staged rows with the registers without posting or changing balances.
function epfMappingRecordedIndex_(read, value) {
  const vouchers={}, openings={}, members={};
  read(EPF_FINANCE_SHEETS_.VOUCHERS).forEach(function(r){
    const key=value(r,'Voucher Key');if(key)vouchers[key]=r;
  });
  read(EPF_FINANCE_SHEETS_.OPENING).forEach(function(r){
    const key=epfNormalize_(value(r,'Ledger Name'))+'|'+epfMappingDateKey_(epfReadCell_(r,'Opening Date'));
    (openings[key]||(openings[key]=[])).push(r);
  });
  read(EPF_PORTAL_SHEETS.MEMBERS).forEach(function(r){
    const id=value(r,'Member ID');if(id)(members[id]||(members[id]=[])).push(r);
  });
  return {vouchers:vouchers,openings:openings,members:members};
}
function epfMappingDateKey_(v) {
  const d=epfFinanceDate_(v);
  return d?Utilities.formatDate(d,'Asia/Kolkata','yyyy-MM-dd'):'';
}
function epfMappingAlreadyRecorded_(r,index) {
  const value=function(k){const v=epfReadCell_(r,k);return v==null?'':String(v).trim();};
  const num=function(v){return Number(String(v==null?'':v).replace(/[,₹ ]/g,''))||0;};
  const mode=value('Import Type').toLowerCase(),member=value('Member ID'),ledger=value('Ledger Name');
  if(!ledger&&mode!=='member-snapshot')return false;
  if(mode==='vouchers'){
    const date=epfMappingDateKey_(epfReadCell_(r,'Transaction Date')),type=value('Voucher Type'),
      identity=value('Voucher Number')||value('Reference')||value('Narration'),
      rawSide=value('DrCr').toUpperCase(),side=/^(DR|DEBIT|D)$/.test(rawSide)?'Dr':/^(CR|CREDIT|C)$/.test(rawSide)?'Cr':'',
      amount=num(value('Amount'));
    if(!date||!type||!identity||!side||amount<=0)return false;
    const key=[identity,date,epfNormalize_(type),epfNormalize_(ledger),amount,side].join('|'),saved=index.vouchers[key];
    if(!saved)return false;
    const same=function(k){return !value(k)||epfNormalize_(value(k))===epfNormalize_(epfReadCell_(saved,k));};
    return same('Member ID')&&same('Receipt / Payment')&&same('Receipt / Payment Category');
  }
  if(mode==='opening'||mode==='member-openings'){
    const date=epfMappingDateKey_(epfReadCell_(r,'Portal Opening Date')||epfReadCell_(r,'Transaction Date'));
    if(!date)return false;
    const found=index.openings[epfNormalize_(ledger)+'|'+date]||[];
    const dr=num(value('Opening Dr')),cr=num(value('Opening Cr'));
    return (dr>0||cr>0)&&found.some(function(saved){
      return num(epfReadCell_(saved,'Opening Dr'))===dr&&num(epfReadCell_(saved,'Opening Cr'))===cr&&
        (!member||String(epfReadCell_(saved,'Member ID')||'').trim()===member);
    });
  }
  if(mode==='member-snapshot'){
    const found=index.members[member]||[],action=value('Snapshot Action').toUpperCase();
    if(!member||found.length!==1||['NEEDS_MEMBER_ID','INVALID','NO_VALUES','REFERENCE_ONLY'].indexOf(action)>=0)return false;
    const saved=found[0],fields=[
      ['Snapshot Imported Share Balance','Opening Share Balance','number'],
      ['Snapshot Imported Loan Balance','Loan Outstanding Balance','number'],
      ['Snapshot Imported Latest Loan Date','Date of Latest Loan Availed','date']
    ];
    let checked=0;
    for(let i=0;i<fields.length;i++){
      const f=fields[i],source=epfReadCell_(r,f[0]);
      if(source==null||String(source).trim()==='')continue;
      const target=epfReadCell_(saved,f[1]);if(target==null||String(target).trim()==='')return false;
      if(f[2]==='date'){if(!epfMappingDateKey_(source)||epfMappingDateKey_(source)!==epfMappingDateKey_(target))return false;}
      else if(num(source)!==num(target))return false;
      checked++;
    }
    const asOf=epfMappingDateKey_(epfReadCell_(r,'Source As Of Date')||epfReadCell_(r,'Portal Opening Date'));
    if(value('Snapshot Imported Share Balance')&&asOf!==epfMappingDateKey_(epfReadCell_(saved,'Opening Share Balance As Of Date')))return false;
    if(value('Snapshot Imported Loan Balance')&&asOf!==epfMappingDateKey_(epfReadCell_(saved,'Loan Outstanding As Of Date')))return false;
    return checked>0;
  }
  return false;
}
// Check access through Drive first. A refused SpreadsheetApp.openById can fail
// the whole request, which hid every other count behind one unshared file.
function epfMappingArchiveSpreadsheet_(id) {
  try { Drive.Files.get(id,{fields:'id',supportsAllDrives:true}); }
  catch(e) {
    if(/not found|permission|forbidden|403|404/i.test(String(e&&e.message||e)))throw new Error('The portal account cannot open the bank statement archive spreadsheet. Its owner must share it with the Google account that runs this portal. The other counts are complete.');
  }
  return epfOpenById_(id);
}
function epfMappingActionRows_() {
  const rows=[],warnings=[];let alreadyRecorded=0;
  const read=function(name){return epfReadTable_(name,false).records||[];};
  const value=function(r,k){return String(epfReadCell_(r,k)||'').trim();};
  const date=function(v){return v instanceof Date?Utilities.formatDate(v,'Asia/Kolkata','yyyy-MM-dd'):String(v||'');};
  const add=function(category,id,member,ledger,when,reason,route,facts){
    rows.push({category:category,id:id||'',member:member||'',ledger:ledger||'',date:date(when),reason:reason||'',route:route,facts:facts||[]});
  };
  const source=function(label,fn){try{fn();}catch(e){warnings.push(label+' could not be checked. '+String(e.message||'Please retry.'));}};
  source('Tally import review',function(){
    const index=epfMappingRecordedIndex_(read,value);
    read(EPF_FINANCE_SHEETS_.REVIEW).forEach(function(r){
      const status=epfNormalize_(value(r,'Status')),mapping=epfNormalize_(value(r,'Mapping Status'));
      if(['pending','requiresmemberid','needsreview','mismatch'].indexOf(status)<0)return;
      if(status==='pending'&&!/needs|unmatched|mismatch|review/.test(mapping)&&epfMappingAlreadyRecorded_(r,index)){alreadyRecorded++;return;}
      const mismatch=status!=='pending'||/needs|unmatched|mismatch|review/.test(mapping);
      add(mismatch?'Tally mapping exceptions':'Tally pending review',value(r,'Review ID'),value(r,'Member ID'),value(r,'Ledger Name'),epfReadCell_(r,'Transaction Date'),
        [value(r,'Status'),value(r,'Mapping Status'),value(r,'Notes')].filter(Boolean).join(' · '),'admin-financial-statements',
        [['Member name','Member Name'],['Tally group','Tally Group Name'],['Voucher','Voucher Type'],['Voucher number','Voucher Number'],['Amount','Amount'],['Dr / Cr','DrCr'],['Reference','Reference'],['Narration','Narration'],['Opening Dr','Opening Dr'],['Opening Cr','Opening Cr'],
         ['Kind of import','Import Type'],['Source file','Source File'],['Worksheet','Worksheet'],['Preview made on','Created At']].map(function(f){return [f[0],f[1]==='Created At'?date(epfReadCell_(r,f[1])):value(r,f[1])];}).filter(function(f){return f[1]&&f[1]!=='0';}));
    });
  });
  source('Bank statement reconciliation',function(){
    const merged={},setting=epfSettingRecord_([EPF_FINANCE_BANK_ARCHIVE_SETTING_]);
    if(setting&&setting.value){
      const ss=epfMappingArchiveSpreadsheet_(String(setting.value).trim());
      const sheet=ss.getSheetByName('Reconciliation Queue');
      if(!sheet)throw new Error('The archive reconciliation sheet is missing.');
      epfFinanceReadExternalTable_(sheet).records.forEach(function(r){const id=value(r,'Reconciliation ID');if(id)merged[id]=r;});
    }
    read(EPF_FINANCE_SHEETS_.BANK_RECONCILIATION).forEach(function(r){const id=value(r,'Reconciliation ID');if(id&&!merged[id])merged[id]=r;});
    Object.keys(merged).forEach(function(id){const r=merged[id],status=epfNormalize_(value(r,'Status'));
      if(['pending','pendingreview','needsreview','unmatched','requiresmemberid','matchedportalpending'].indexOf(status)<0)return;
      add('Bank reconciliation',id,value(r,'Member ID'),value(r,'Counterparty Ledger Name'),epfReadCell_(r,'Transaction Date'),
        [value(r,'Status'),value(r,'Receipt / Payment Category'),value(r,'Notes')].filter(Boolean).join(' · '),'admin-bank-statement');
    });
  });
  source('Duplicate alerts',function(){read(EPF_FINANCE_SHEETS_.DUPLICATES).forEach(function(r){
    if(epfNormalize_(value(r,'Status'))!=='pending')return;
    add('Possible duplicates',value(r,'Duplicate Alert ID'),value(r,'Member ID'),value(r,'Category'),epfReadCell_(r,'Transaction Date'),value(r,'Reason'),'admin-financial-statements');
  });});
  source('Legacy loan completion',function(){
    epfLegacyLoanCandidates_().forEach(function(c){
      const missing=[];
      if(!c.outstandingAsOfDate)missing.push('balance date');
      if(!(Number(c.outstandingPrincipal)>0))missing.push('principal');
      if(!(Number(c.annualInterestRate)>0))missing.push('interest rate');
      if(!(Number(c.emiAmount)>0))missing.push('EMI');
      if(c.outstandingInterest==null||c.outstandingInterest==='')missing.push('legacy interest');
      add('Legacy loan completion',c.loanAccountId||c.sourceKey,c.memberId,c.loanType,c.outstandingAsOfDate,
        missing.length?'Verify '+missing.join(', '):'Ready for historical loan review or confirmation.','admin-legacy-loans');
    });
    read(EPF_LEGACY_LOAN_CASES_).forEach(function(r){
      const status=value(r,'Case Status');
      if(['SIGNED_PENDING_ADMIN_REVIEW','CORRECTION_REQUESTED','EMAIL_FAILED'].indexOf(status)<0)return;
      add('Legacy loan completion',value(r,'Case ID'),value(r,'Member ID'),value(r,'Proposed Loan Account ID'),' ',status,'admin-legacy-loans');
    });
  });
  return {rows:rows,warnings:warnings,alreadyRecorded:alreadyRecorded};
}

function epfAdminGetMappingActionList(token,category,page) {
  try{
    epfRequireAdmin_(token);
    const result=epfMappingActionRows_(),counts={};
    result.rows.forEach(function(r){counts[r.category]=(counts[r.category]||0)+1;});
    const selected=String(category||'ALL'),filtered=selected==='ALL'?result.rows:result.rows.filter(function(r){return r.category===selected;});
    const pages=Math.max(1,Math.ceil(filtered.length/50)),index=Math.min(pages-1,Math.max(0,Math.floor(Number(page)||0)));
    return {success:true,counts:counts,total:result.rows.length,alreadyRecorded:result.alreadyRecorded,rows:filtered.slice(index*50,index*50+50),page:index,pages:pages,warnings:result.warnings};
  }catch(e){return {success:false,message:e.message||'Mapping actions could not be loaded.'};}
}
