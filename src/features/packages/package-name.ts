const packageName = /^(?:@[a-z\d-][a-z\d._~-]*\/)?[a-z\d-][a-z\d._~-]*$/;

export function parsePackageName(input: string) {
  const name = input.trim().toLowerCase();
  return name.length <= 214 && packageName.test(name) ? name : null;
}
