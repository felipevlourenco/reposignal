const loginPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;

export function parseGitHubLogin(value: string) {
  const login = value.trim();
  return loginPattern.test(login) ? login : null;
}

export function accountPath(login: string, page = 1) {
  const path = `/accounts/${encodeURIComponent(login)}`;
  return page > 1 ? `${path}?page=${page}` : path;
}
