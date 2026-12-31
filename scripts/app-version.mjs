import fs from 'node:fs';

/**
 * npm only accepts versions like 1.0.1, so package.json holds that and players see 1.001.
 * Raise the last number for every Play Store upload: 1.0.2 gives name 1.002 and code 2.
 * After 1.0.999 comes 2.0.0, with code 1000.
 */
export function toAppVersion(version) {
  const match = /^([1-9]\d*)\.0\.(\d{1,3})$/.exec(version);
  const code = match ? (Number(match[1]) - 1) * 1000 + Number(match[2]) : 0;
  if (code < 1) {
    throw new Error(`package.json version "${version}" must look like 1.0.1, up to 1.0.999.`);
  }
  return { name: `${match[1]}.${match[2].padStart(3, '0')}`, code };
}

export const appVersion = toAppVersion(
  JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version,
);
