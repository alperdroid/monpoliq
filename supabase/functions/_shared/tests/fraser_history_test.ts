// Run: deno run --allow-read supabase/functions/_shared/tests/fraser_history_test.ts
import { FRASER_COLLECTIONS, countsOn, parseBrowseData, itemFromMetadata, fraserEntries, fraserTitle, type FraserItem } from '../fraser-history.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

const mester = FRASER_COLLECTIONS.find(c => c.president === 'Loretta J. Mester')!;
const evans = FRASER_COLLECTIONS.find(c => c.president === 'Charles L. Evans')!;
check('no New York collection (it comes from BIS)', !FRASER_COLLECTIONS.some(c => c.bank === 'New York'));
check('counts only in office and in a voting year (Cleveland votes 2018, 2020, 2022, 2024)',
  countsOn(mester, '2018-05-01') && !countsOn(mester, '2019-05-01') && countsOn(mester, '2024-06-30') && !countsOn(mester, '2024-07-01'));
check('Evans: Chicago voted in 2023 but he left on 9 January', countsOn(evans, '2023-01-05') && !countsOn(evans, '2023-01-09'));

const page = `<script>var browseByData = {"2010s":{"items":[{"id":"669868","sort_title":"Acknowledging Uncertainty","url":"/title/statements-speeches-loretta-j-mester-9033/acknowledging-uncertainty-669868","decade":"2010","name":"Acknowledging Uncertainty"}]},"2020s":{"items":[{"id":"669904","url":"/title/x/modernizing-payments-system-669904","decade":"2020","name":"Modernizing Our Payments System"}]}};
        var browse = '2010s';</script>`;
const listed = parseBrowseData(page);
check('collection page: items of every decade from the page script', listed.length === 2 && listed[0].id === '669868' && listed[1].decade === '2020');
check('collection page without the script: nothing', parseBrowseData('<html></html>').length === 0);

const meta = { titleInfo: [{ title: 'Modernizing Our  Payments System', subTitle: '[Remarks at] ...' }], originInfo: { sortDate: '2020-02-14' },
  recordInfo: { recordIdentifier: ['669904'] },
  location: { pdfUrl: ['https://fraser.stlouisfed.org/docs/historical/frbclev/presidents/mester_20200214.pdf'], textUrl: ['https://fraser.stlouisfed.org/files/text/historical/frbclev/presidents/mester_20200214.txt'] } };
const it = itemFromMetadata(meta, mester)!;
check('item metadata: date, title, text and PDF', it.date === '2020-02-14' && it.title === 'Modernizing Our Payments System' && it.item === '669904'
  && !!it.text_url?.endsWith('.txt') && !!it.pdf_url?.endsWith('.pdf'));
check('item without a date is dropped', itemFromMetadata({ ...meta, originInfo: {} }, mester) === null);
check('a video item is dropped (Kaplan 2017: an .mp4 in the PDF field, no text)',
  itemFromMetadata({ ...meta, physicalDescription: { internetMediaType: ['video/mp4'] } }, mester) === null
  && itemFromMetadata({ ...meta, location: { ...meta.location, pdfUrl: ['https://fraser.stlouisfed.org/docs/x/kaplan_laborforce20170405.mp4'] } }, mester) === null);
check('title in the "Name: Title" form', fraserTitle(it) === 'Loretta J. Mester: Modernizing Our Payments System');

const idx: FraserItem[] = [it, { ...it, date: '2019-03-01', item: '1' }, { ...it, president: 'Someone Else', item: '2' }, { ...it, text_url: null, pdf_url: null, item: '3' }];
const e2020 = fraserEntries(idx, 2020);
check('year entries: voting year only, known presidents, readable', e2020.length === 1 && e2020[0].item === '669904' && fraserEntries(idx, 2019).length === 0);

const built = JSON.parse(await Deno.readTextFile(new URL('../fraser_index.json', import.meta.url)));
const bad = (built.items as FraserItem[]).filter(x => { const c = FRASER_COLLECTIONS.find(k => k.president === x.president);
  return !c || !countsOn(c, x.date) || !(x.text_url || x.pdf_url) || (!!x.pdf_url && !/\.pdf$/i.test(x.pdf_url)); });
check('the built index holds only speeches that count, as documents', built.items.length > 200 && bad.length === 0, `${built.items.length} items, ${bad.length} wrong`);

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
