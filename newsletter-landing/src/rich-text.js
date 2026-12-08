export function inlineRichText(value = '') {
  const text = String(value);
  const segments = [];
  const boldPattern = /\*\*([^*\n]+?)\*\*/g;
  let cursor = 0;
  let match;

  while ((match = boldPattern.exec(text))) {
    if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index), bold: false });
    segments.push({ text: match[1], bold: true });
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) segments.push({ text: text.slice(cursor), bold: false });
  return segments.length ? segments : [{ text, bold: false }];
}

export function paragraphLines(value = '') {
  return String(value).replace(/\r\n?/g, '\n').split('\n');
}

export function renderParagraphRichText(element, value = '') {
  const fragment = document.createDocumentFragment();

  for (const line of paragraphLines(value)) {
    const paragraph = document.createElement('p');
    for (const segment of inlineRichText(line)) {
      const content = document.createTextNode(segment.text);
      if (segment.bold) {
        const strong = document.createElement('strong');
        strong.append(content);
        paragraph.append(strong);
      } else {
        paragraph.append(content);
      }
    }
    if (!line) paragraph.append(document.createElement('br'));
    fragment.append(paragraph);
  }

  element.replaceChildren(fragment);
}
