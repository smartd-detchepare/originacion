import { escaparHtml } from './escapar-html';

describe('escaparHtml', () => {
  it('escapa los caracteres que HTML interpreta', () => {
    expect(escaparHtml(`<img src=x onerror="alert('x')"> & más`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; más',
    );
  });

  it('deja intacto el texto sin caracteres especiales', () => {
    expect(escaparHtml('Ana Rojas')).toBe('Ana Rojas');
  });
});
