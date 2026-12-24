// Vite's `?url` imports: the asset's served address (vite/client is not in this app's types).
declare module '*?url' {
  const url: string;
  export default url;
}

// Stylesheets imported for their effect (main.tsx): Vite bundles them. TypeScript 6 checks side-effect imports.
declare module '*.css';
