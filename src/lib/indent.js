// Two spaces, or four where that is the custom
export const indentSize = (tabSize, language) => ([2, 4, 8].includes(tabSize) ? tabSize : ["python", "java", "c", "cpp", "php"].includes(language) ? 4 : 2);
