// Keep tokens out of request URLs, referrers, history and analytics. Do not consume
// the Auth token until the recipient explicitly submits their chosen password.
export function consumeInvitationFragment(location:Pick<Location,'hash'|'pathname'|'search'>,history:Pick<History,'replaceState'>):string{
 const raw=new URLSearchParams(location.hash.replace(/^#/,''));
 const token=raw.get('invite');
 if(token===null)return '';
 history.replaceState(null,'',location.pathname+location.search);
 return /^[a-f0-9]{32,256}$/i.test(token)?token:'';
}
