export type AppRoute =
  | { page: 'dashboard' }
  | { page: 'new-project' }
  | { page: 'preview'; projectId: string }
  | { page: 'script'; projectId: string }
  | { page: 'voice'; projectId: string }
  | { page: 'mix-export'; projectId: string }
  | { page: 'history' }
  | { page: 'settings' };

export function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/dashboard') {
    return { page: 'dashboard' };
  }
  if (clean === '/projects/new') {
    return { page: 'new-project' };
  }
  if (clean === '/history') {
    return { page: 'history' };
  }
  if (clean === '/settings') {
    return { page: 'settings' };
  }

  const projectMatch = /^\/projects\/([^/]+)\/(preview|script|voice|mix-export)$/.exec(clean);
  if (projectMatch) {
    const projectId = decodeURIComponent(projectMatch[1]);
    const section = projectMatch[2] as 'preview' | 'script' | 'voice' | 'mix-export';
    return { page: section, projectId };
  }

  const bareProjectMatch = /^\/projects\/([^/]+)$/.exec(clean);
  if (bareProjectMatch && bareProjectMatch[1] !== 'new') {
    return { page: 'preview', projectId: decodeURIComponent(bareProjectMatch[1]) };
  }

  return { page: 'dashboard' };
}

export function routeToPath(route: AppRoute): string {
  switch (route.page) {
    case 'dashboard':
      return '/dashboard';
    case 'new-project':
      return '/projects/new';
    case 'preview':
      return `/projects/${encodeURIComponent(route.projectId)}/preview`;
    case 'script':
      return `/projects/${encodeURIComponent(route.projectId)}/script`;
    case 'voice':
      return `/projects/${encodeURIComponent(route.projectId)}/voice`;
    case 'mix-export':
      return `/projects/${encodeURIComponent(route.projectId)}/mix-export`;
    case 'history':
      return '/history';
    case 'settings':
      return '/settings';
  }
}

export function isProjectPage(page: AppRoute['page']): page is 'preview' | 'script' | 'voice' | 'mix-export' {
  return page === 'preview' || page === 'script' || page === 'voice' || page === 'mix-export';
}
