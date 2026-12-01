// Vite's `?url` imports: the asset's served address (vite/client is not in this app's types).
declare module '*?url' {
  const url: string;
  export default url;
}
