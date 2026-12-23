/** Vite hands a `?raw` import back as the file's text. */
declare module '*.svg?raw' {
  const content: string;
  export default content;
}
