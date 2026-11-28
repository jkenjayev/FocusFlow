// Tests only: the one Node call the style guard needs, without adding @types/node to the project.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
