// Fixtures are imported as text through Vite's `?raw` suffix, so tests need no file I/O.
declare module '*?raw' {
  const text: string;
  export default text;
}
