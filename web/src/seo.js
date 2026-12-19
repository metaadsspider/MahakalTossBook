const origin = 'https://www.mahakaltossbook.com';
export function metadata(path, name='Mahakal Toss Book', signedIn=false) {
  const terms = path === '/terms';
  const login = !signedIn && (path === '/' || path === '/login');
  if (!terms && !login) return {title:name,description:'',url:'',robots:'noindex, nofollow'};
  return {
    title: name + (terms ? ' | Rules and Terms' : ' | Login and Account Help'),
    description: terms
      ? 'Read the rules for '+name+', including eligibility, account security, deposits, withdrawals and how cricket toss results are settled.'
      : 'Sign in to '+name+' with your user ID, get help recovering your password, or read the rules for cricket toss betting before using your account.',
    url: origin + (terms ? '/terms' : '/'),
    robots: 'index, follow'
  };
}

export function updateMetadata(page) {
  document.title=page.title;
  for (const [key,value] of Object.entries({robots:page.robots,description:page.description,
    'og:title':page.title,'og:description':page.description,'og:url':page.url})) {
    const attribute=key.startsWith('og:')?'property':'name';
    const el=document.head.querySelector('meta['+attribute+'="'+key+'"]') || document.createElement('meta');
    if (!value) { el.remove(); continue; }
    el.setAttribute(attribute,key);
    el.content=value;
    if (!el.isConnected) document.head.append(el);
  }
  const link=document.head.querySelector('link[rel="canonical"]') || document.createElement('link');
  if (!page.url) return link.remove();
  link.rel='canonical';
  link.href=page.url;
  if (!link.isConnected) document.head.append(link);
}
