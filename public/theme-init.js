(() => {
  try {
    const saved = localStorage.getItem('zipper-theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved =
      saved === 'black' || saved === 'white'
        ? saved
        : prefersDark
          ? 'black'
          : 'white';
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme =
      resolved === 'black' ? 'dark' : 'light';
  } catch {
    document.documentElement.dataset.theme = 'black';
  }
})();
