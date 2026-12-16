// The bundler's require.context (Turbopack and webpack), which @types/node does not know.
declare namespace NodeJS {
  interface Require {
    context(folder: string, recursive: boolean, files: RegExp): (file: string) => unknown;
  }
}
