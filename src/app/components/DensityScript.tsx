/**
 * Inline boot script — applies the saved density preference to <html data-density>
 * before paint, avoiding FOUC. Reads `tavo-density` from localStorage.
 * Render this once in the root layout, before <body>'s reactive content.
 */
export function DensityScript() {
  const code = `(function(){try{var d=localStorage.getItem("tavo-density");if(d==="compact"){document.documentElement.setAttribute("data-density","compact")}}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
