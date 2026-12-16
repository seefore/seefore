import { expect, test } from 'vitest';
import { parse } from 'yaml';
import type { ModelRecord } from '../src/model/answer.ts';
import type { SourceFile } from '../src/model/read.ts';
import { depthOf, diagramAt, focusesOf, focusFor, litBy, litByItem, pathLight, scenarioView, viewOf, withRows } from '../src/model/view.ts';
import type { Depth, View } from '../src/model/view.ts';
import { SIGNING } from './groups.ts';
import { read } from './golden.ts';

/** A shop and a partner: one system with parts, one with none, and an app with parts of its own. */
const SHOP: SourceFile[] = [
  { path: 'people/person-customer.yaml', text: 'name: Customer\n' },
  { path: 'systems/system-shop.yaml', text: 'name: Shop\n' },
  { path: 'systems/system-partner.yaml', text: 'name: Partner\nexternal: true\n' },
  { path: 'apps/app-web.yaml', text: 'name: Web\nin: system-shop\nkind: browser\n' },
  { path: 'apps/app-api.yaml', text: 'name: API\nin: system-shop\ntechnology: [tech-go]\n' },
  { path: 'stores/store-orders.yaml', text: 'name: Orders\nin: system-shop\nkind: database\n' },
  { path: 'stores/store-sessions.yaml', text: 'name: Sessions\nin: app-api\nkind: kv\n' },
  { path: 'components/component-checkout.yaml', text: 'name: Checkout\nin: app-api\n' },
  { path: 'apps/app-gateway.yaml', text: 'name: Gateway\nin: system-shop\nkind: proxy\n' },
  { path: 'systems/system-dns.yaml', text: 'name: DNS\n' },
  { path: 'technologies/tech-go.yaml', text: 'name: Go\n' },
];

const file = (path: string, text: string): SourceFile => ({ path, text });
const connection = (id: string, from: string, to: string, more = ''): SourceFile => file(`connections/${id}.yaml`, `from: ${from}\nto: ${to}\n${more}`);
/** The records of files, each as its folder, its file's name and what its YAML holds: the view reads no more. */
const recordsOf = (files: readonly SourceFile[]): ModelRecord[] =>
  files.map(({ path, text }) => ({ kind: path.split('/')[0] as string, id: (path.split('/')[1] as string).replace(/\.yaml$/, ''), file: path, fields: parse(text) as Record<string, unknown> }));
const records = (...files: SourceFile[]) => recordsOf([...SHOP, ...files]);
const view = (depth: Depth, ...files: SourceFile[]) => viewOf(records(...files), depth);
/** Each box as `id`, `id in frame`, and `[id]` for a frame. */
const boxesIn = ({ boxes }: View) => boxes.map((box) => `${box.frame ? `[${box.id}]` : box.id}${box.in ? ` in ${box.in}` : ''}`);
const boxesOf = (depth: Depth, ...files: SourceFile[]) => boxesIn(view(depth, ...files));
/** Each arrow as `from > to: connections`, and `< back` for those the other way. */
const arrowsIn = ({ arrows }: View) => arrows.map((arrow) => `${arrow.from} > ${arrow.to}: ${arrow.connections.join(' ')}${arrow.back ? ` < ${arrow.back.join(' ')}` : ''}`);
const arrowsOf = (depth: Depth, ...files: SourceFile[]) => arrowsIn(view(depth, ...files));
/** Each box at the top as `id: zone`, and `caller` for an external system with the people. */
const zonesOf = (depth: Depth, ...files: SourceFile[]) =>
  view(depth, ...files)
    .boxes.filter((box) => box.in === undefined)
    .map((box) => `${box.id}: ${box.zone}${box.caller ? ' caller' : ''}`);

test('Systems draws each person and each system, with no frame or technology', () => {
  expect(boxesOf('systems')).toEqual(['person-customer', 'system-dns', 'system-partner', 'system-shop']);
  expect(view('systems').boxes).toEqual([
    { id: 'person-customer', kind: 'people', name: 'Customer', frame: false, zone: 'people' },
    { id: 'system-dns', kind: 'systems', name: 'DNS', frame: false, zone: 'ours' },
    { id: 'system-partner', kind: 'systems', name: 'Partner', frame: false, external: true, zone: 'external' },
    { id: 'system-shop', kind: 'systems', name: 'Shop', frame: false, zone: 'ours', opens: 'containers' },
  ]);
});

test('Containers opens a system with parts, leaves a system with none a box, and keeps a store an app keeps inside its app', () => {
  expect(boxesOf('containers')).toEqual(['person-customer', 'system-dns', 'system-partner', '[system-shop]', 'app-api in system-shop', 'app-gateway in system-shop', 'app-web in system-shop', 'store-orders in system-shop']);
  expect(view('containers').boxes.find((box) => box.id === 'app-web')).toEqual({ id: 'app-web', kind: 'apps', name: 'Web', in: 'system-shop', frame: false, type: 'browser' });
});

test('Components opens an app with components or a store it keeps, and leaves an app with nothing inside a box', () => {
  expect(boxesOf('components')).toEqual([
    'person-customer',
    'system-dns',
    'system-partner',
    '[system-shop]',
    '[app-api] in system-shop',
    'app-gateway in system-shop',
    'app-web in system-shop',
    'store-orders in system-shop',
    'store-sessions in app-api',
    'component-checkout in app-api',
  ]);
});

test('an end is drawn at the deepest drawn thing, and an end may be a frame', () => {
  const files = [connection('connection-pay', 'component-checkout', 'system-partner'), connection('connection-look', 'person-customer', 'system-shop')];
  expect(arrowsOf('systems', ...files)).toEqual(['person-customer > system-shop: connection-look', 'system-shop > system-partner: connection-pay']);
  expect(arrowsOf('containers', ...files)).toEqual(['person-customer > system-shop: connection-look', 'app-api > system-partner: connection-pay']);
  expect(arrowsOf('components', ...files)).toEqual(['person-customer > system-shop: connection-look', 'component-checkout > system-partner: connection-pay']);
});

test('several connections between the same two drawn boxes are one arrow that names them all', () => {
  const files = [connection('connection-b-buys', 'person-customer', 'app-web'), connection('connection-a-asks', 'person-customer', 'app-api')];
  expect(arrowsOf('systems', ...files)).toEqual(['person-customer > system-shop: connection-a-asks connection-b-buys']);
  expect(arrowsOf('containers', ...files)).toEqual(['person-customer > app-api: connection-a-asks', 'person-customer > app-web: connection-b-buys']);
});

test('a pair of boxes with arrows both ways is one arrow with both directions, and a pair one way only is not', () => {
  const files = [connection('connection-b-buys', 'person-customer', 'app-web'), connection('connection-a-asks', 'person-customer', 'app-api'), connection('connection-c-calls', 'system-shop', 'person-customer')];
  expect(arrowsOf('systems', ...files)).toEqual(['person-customer > system-shop: connection-a-asks connection-b-buys < connection-c-calls']);
  expect(view('systems', ...files).arrows.map((arrow) => arrow.id)).toEqual(['person-customer->system-shop']);
  expect(arrowsOf('containers', ...files)).toEqual(['person-customer > app-api: connection-a-asks', 'person-customer > app-web: connection-b-buys', 'system-shop > person-customer: connection-c-calls']);
  expect(view('containers', ...files).arrows.every((arrow) => arrow.back === undefined)).toBe(true);
});

test('a person is with the people, a system of ours is ours, and an outside system is external', () => {
  const files = [connection('connection-pays', 'component-checkout', 'system-partner'), connection('connection-looks', 'person-customer', 'app-web')];
  expect(zonesOf('systems', ...files)).toEqual(['person-customer: people', 'system-dns: ours', 'system-partner: external', 'system-shop: ours']);
  // Only the boxes at the top have a zone, and it is the same at every depth.
  expect(zonesOf('components', ...files)).toEqual(zonesOf('systems', ...files));
  expect(view('containers', ...files).boxes.filter((box) => box.zone !== undefined).map((box) => box.id)).toEqual(['person-customer', 'system-dns', 'system-partner', 'system-shop']);
});

test('an outside system that calls ours, or anything in it, and is called by none of ours is a caller with the people', () => {
  const bank = file('systems/system-bank.yaml', 'name: Bank\nexternal: true\n');
  const files = [bank, connection('connection-settles', 'system-bank', 'component-checkout'), connection('connection-pays', 'component-checkout', 'system-partner'), connection('connection-answers', 'system-partner', 'system-shop')];
  expect(zonesOf('systems', ...files)).toEqual(['person-customer: people', 'system-bank: people caller', 'system-dns: ours', 'system-partner: external', 'system-shop: ours']);
  expect(zonesOf('containers', ...files)).toEqual(zonesOf('systems', ...files));
  // An outside system that calls nothing of ours is no caller.
  expect(zonesOf('systems', bank, connection('connection-settles', 'system-bank', 'system-partner'))).toContain('system-bank: external');
});

test('no arrow is drawn inside one box, nor between a frame and what it holds, and what a connection passes through is not drawn', () => {
  const files = [connection('connection-reads', 'app-api', 'store-orders', 'via: [app-gateway]\n'), connection('connection-keeps', 'component-checkout', 'store-sessions'), connection('connection-runs', 'app-api', 'component-checkout'), connection('connection-serves', 'system-shop', 'app-web')];
  expect(arrowsOf('systems', ...files)).toEqual([]);
  expect(arrowsOf('containers', ...files)).toEqual(['app-api > store-orders: connection-reads']);
  expect(arrowsOf('components', ...files)).toEqual(['app-api > store-orders: connection-reads', 'component-checkout > store-sessions: connection-keeps']);
});

test('a connection with an end that names nothing drawable is skipped', () => {
  const read = { records: records(connection('connection-lost', 'person-customer', 'system-nowhere'), connection('connection-technical', 'person-customer', 'tech-go')) };
  expect(viewOf(read.records, 'components').arrows).toEqual([]);
});

test('a box lights itself, its arrows and the boxes at their other ends, and nothing else', () => {
  const files = [connection('connection-looks', 'person-customer', 'app-web'), connection('connection-pays', 'component-checkout', 'system-partner')];
  expect(litBy(view('systems', ...files), 'person-customer')).toEqual({ boxes: ['person-customer', 'system-shop'], arrows: ['person-customer->system-shop'] });
  expect(litBy(view('systems', ...files), 'system-dns')).toEqual({ boxes: ['system-dns'], arrows: [] });
});

test('an arrow lights itself and its two ends', () => {
  const files = [connection('connection-looks', 'person-customer', 'app-web'), connection('connection-pays', 'component-checkout', 'system-partner')];
  expect(litBy(view('systems', ...files), 'system-shop->system-partner')).toEqual({ boxes: ['system-partner', 'system-shop'], arrows: ['system-shop->system-partner'] });
});

test('the frames a bright box is in are bright, at any depth, and the other boxes in them are not, nor what an end that is a frame holds', () => {
  const files = [connection('connection-looks', 'person-customer', 'app-web'), connection('connection-pays', 'component-checkout', 'system-partner'), connection('connection-asks', 'system-dns', 'system-shop')];
  expect(litBy(view('containers', ...files), 'person-customer')).toEqual({ boxes: ['person-customer', 'system-shop', 'app-web'], arrows: ['person-customer->app-web'] });
  expect(litBy(view('components', ...files), 'system-partner')).toEqual({ boxes: ['system-partner', 'system-shop', 'app-api', 'component-checkout'], arrows: ['component-checkout->system-partner'] });
  expect(litBy(view('containers', ...files), 'system-dns')).toEqual({ boxes: ['system-dns', 'system-shop'], arrows: ['system-dns->system-shop'] });
});

test('a frame lights nothing', () => {
  const files = [connection('connection-looks', 'person-customer', 'app-web')];
  expect(litBy(view('containers', ...files), 'system-shop')).toBeUndefined();
  expect(litBy(view('components', ...files), 'app-api')).toBeUndefined();
});

test('an id that is neither a box nor an arrow of the view lights nothing', () => {
  const files = [connection('connection-looks', 'person-customer', 'app-web')];
  expect(litBy(view('systems', ...files), 'system-nowhere')).toBeUndefined();
  // Drawn at a deeper depth only, and an arrow of another depth.
  expect(litBy(view('systems', ...files), 'app-web')).toBeUndefined();
  expect(litBy(view('systems', ...files), 'person-customer->app-web')).toBeUndefined();
});

test('the depth in the address is Systems when none is given or it is not known', () => {
  expect([depthOf(null), depthOf('containers'), depthOf('components'), depthOf('Components'), depthOf('')]).toEqual(['systems', 'containers', 'components', 'systems', 'systems']);
});

/** A bank: a second system with an app, named in small letters. */
const BANK = [file('systems/system-bank.yaml', 'name: bank\n'), file('apps/app-ledger.yaml', 'name: Ledger\nin: system-bank\n')];

test('a focus can be a system with something in it at both deeper depths, and at Components an app with a component too, under its system, by name without regard to capitals', () => {
  const all = records(...BANK, file('components/component-cart.yaml', 'name: Cart\nin: app-web\n'));
  expect(focusesOf(all, 'systems')).toEqual([]);
  // The partner has no parts.
  expect(focusesOf(all, 'containers')).toEqual([
    { id: 'system-bank', name: 'bank' },
    { id: 'system-shop', name: 'Shop' },
  ]);
  // The ledger has nothing inside: the bank stands with no app under it.
  expect(focusesOf(all, 'components')).toEqual([
    { id: 'system-bank', name: 'bank' },
    { id: 'system-shop', name: 'Shop' },
    { id: 'app-api', name: 'API', in: 'system-shop' },
    { id: 'app-web', name: 'Web', in: 'system-shop' },
  ]);
});

test('an app that holds only a store is no choice at Components: its id means its system, whose view opens it', () => {
  const all = records(...BANK, file('stores/store-books.yaml', 'name: Books\nin: app-ledger\n'));
  expect(focusesOf(all, 'components').map((choice) => choice.id)).toEqual(['system-bank', 'system-shop', 'app-api']);
  expect(focusFor(all, 'components', 'app-ledger')).toBe('system-bank');
  expect(viewOf(all, 'components', 'app-ledger')).toEqual(viewOf(all, 'components'));
  expect(boxesIn(viewOf(all, 'components', 'system-bank'))).toEqual(['[system-bank]', '[app-ledger] in system-bank', 'store-books in app-ledger']);
});

test('at Components a focused system is a frame with its apps opened, and another system it has a line with is one closed box', () => {
  const focused = viewOf(records(...BANK, connection('connection-looks', 'person-customer', 'app-web'), connection('connection-books', 'component-checkout', 'app-ledger')), 'components', 'system-shop');
  expect(boxesIn(focused)).toEqual([
    'person-customer',
    'system-bank',
    '[system-shop]',
    '[app-api] in system-shop',
    'app-gateway in system-shop',
    'app-web in system-shop',
    'store-orders in system-shop',
    'store-sessions in app-api',
    'component-checkout in app-api',
  ]);
  // A line from a component to an app of another system ends at that system.
  expect(arrowsIn(focused)).toEqual(['person-customer > app-web: connection-looks', 'component-checkout > system-bank: connection-books']);
});

/** Each box that can be a focus, as `id: depth`. */
const opensOf = (view: View) => view.boxes.flatMap((box) => (box.opens !== undefined ? [`${box.id}: ${box.opens}`] : []));

test('a box that can be the focus says at which depth it first is, and the focus itself does not at its own depth', () => {
  const all = records(...BANK);
  const opens = opensOf;
  // The partner has no parts; the ledger and the web hold nothing, and the API holds a component.
  expect(opens(viewOf(all, 'systems'))).toEqual(['system-bank: containers', 'system-shop: containers']);
  expect(opens(viewOf(all, 'containers'))).toEqual(['system-bank: containers', 'system-shop: containers', 'app-api: components']);
  expect(opens(viewOf(all, 'containers', 'system-shop'))).toEqual(['app-api: components']);
  expect(opens(viewOf(all, 'components', 'system-shop'))).toEqual(['system-shop: containers', 'app-api: components']);
  expect(opens(viewOf(all, 'components', 'app-api'))).toEqual([]);
});

test('the address of the diagram holds the depth and the focus, and Systems has neither', () => {
  expect([diagramAt('systems'), diagramAt('systems', 'system-shop'), diagramAt('containers'), diagramAt('containers', 'system-shop'), diagramAt('components', 'app-api')]).toEqual([
    '/',
    '/',
    '/?depth=containers',
    '/?depth=containers&focus=system-shop',
    '/?depth=components&focus=app-api',
  ]);
});

test('a focused system is a frame with what is inside it, and another system it has a line with is one closed box', () => {
  const focused = viewOf(records(...BANK, connection('connection-looks', 'person-customer', 'app-web'), connection('connection-books', 'component-checkout', 'app-ledger')), 'containers', 'system-shop');
  expect(boxesIn(focused)).toEqual(['person-customer', 'system-bank', '[system-shop]', 'app-api in system-shop', 'app-gateway in system-shop', 'app-web in system-shop', 'store-orders in system-shop']);
  expect(focused.boxes.find((box) => box.id === 'system-bank')).toEqual({ id: 'system-bank', kind: 'systems', name: 'bank', frame: false, zone: 'ours', opens: 'containers' });
  // A line from inside to an app of another system ends at that system.
  expect(arrowsIn(focused)).toEqual(['person-customer > app-web: connection-looks', 'app-api > system-bank: connection-books']);
});

test('around a focus, a line between two neighbours is not drawn, nor a box with no line to the focus', () => {
  const focused = viewOf(records(...BANK, connection('connection-asks', 'person-customer', 'system-bank'), connection('connection-pays', 'app-ledger', 'system-partner'), connection('connection-reads', 'app-api', 'store-orders')), 'containers', 'system-shop');
  expect(arrowsIn(focused)).toEqual(['app-api > store-orders: connection-reads']);
  expect(boxesIn(focused)).toEqual(['[system-shop]', 'app-api in system-shop', 'app-gateway in system-shop', 'app-web in system-shop', 'store-orders in system-shop']);
});

test('a focused app stands with its sister apps and stores as closed boxes, and its system is no frame', () => {
  const files = [
    file('components/component-cart.yaml', 'name: Cart\nin: app-web\n'),
    connection('connection-fills', 'component-cart', 'component-checkout'),
    connection('connection-keeps', 'app-api', 'store-orders'),
    connection('connection-pays', 'component-checkout', 'system-partner'),
    connection('connection-looks', 'person-customer', 'app-web'),
  ];
  const focused = viewOf(records(...files), 'components', 'app-api');
  // The web holds the cart in the whole view; here it is one box, with no frame of the shop round them.
  expect(boxesIn(focused)).toEqual(['system-partner', '[app-api]', 'app-web', 'store-orders', 'store-sessions in app-api', 'component-checkout in app-api']);
  expect(focused.boxes.find((box) => box.id === 'app-api')).toMatchObject({ frame: true, zone: 'ours' });
  expect(arrowsIn(focused)).toEqual(['app-api > store-orders: connection-keeps', 'app-web > component-checkout: connection-fills', 'component-checkout > system-partner: connection-pays']);
});

test('a focus that is not a choice of its depth gives everything', () => {
  const all = records(connection('connection-looks', 'person-customer', 'app-web'), connection('connection-pays', 'component-checkout', 'system-partner'));
  for (const [depth, focus] of [['containers', 'system-nowhere'], ['containers', 'app-api'], ['containers', 'system-partner'], ['components', 'system-partner'], ['components', 'app-web'], ['systems', 'system-shop']] as const) {
    expect(viewOf(all, depth, focus)).toEqual(viewOf(all, depth));
  }
});

test('the focus in the address: a choice itself, else the nearest thing it is in that is one, and else none', () => {
  const all = records();
  expect([focusFor(all, 'containers', 'system-shop'), focusFor(all, 'containers', 'app-api'), focusFor(all, 'containers', 'component-checkout'), focusFor(all, 'components', 'app-api')]).toEqual(['system-shop', 'system-shop', 'system-shop', 'app-api']);
  // A system chosen at Containers is kept at Components. There a component and a store mean their app, and an app with no component its system.
  expect([focusFor(all, 'components', 'system-shop'), focusFor(all, 'components', 'component-checkout'), focusFor(all, 'components', 'store-sessions'), focusFor(all, 'components', 'app-web')]).toEqual(['system-shop', 'app-api', 'app-api', 'system-shop']);
  expect([focusFor(all, 'containers', 'system-partner'), focusFor(all, 'components', 'system-partner'), focusFor(all, 'containers', 'system-dns')]).toEqual([undefined, undefined, undefined]);
  expect([focusFor(all, 'systems', 'system-shop'), focusFor(all, 'containers', null), focusFor(all, 'containers', 'system-nowhere')]).toEqual([undefined, undefined, undefined]);
});

test('a connection to a resource is drawn at the store that holds it', () => {
  const table = file('resources/resource-orders.yaml', 'name: Orders\nin: store-orders\nkind: table\n');
  expect(arrowsOf('containers', table, connection('connection-api-writes-orders', 'app-api', 'resource-orders', 'access: write\n'))).toContain('app-api > store-orders: connection-api-writes-orders');
});

/** A broker, a topic in a store, and what uses them, beside the shop's database. */
const JOBS = file('stores/store-jobs.yaml', 'name: Jobs\nin: system-shop\nkind: broker\n');
const NEWS = file('stores/store-news.yaml', 'name: News\nin: system-shop\nkind: database\n');
const HEADLINES = file('resources/resource-headlines.yaml', 'name: Headlines\nin: store-news\nkind: topic\n');
const reading = (depth: Depth, ...files: SourceFile[]) =>
  view(depth, JOBS, NEWS, HEADLINES, ...files)
    .arrows.filter((arrow) => arrow.reads)
    .map((arrow) => arrow.id);

test('an arrow that only reads a broker, or a queue, a topic or a stream in a store, is marked, and one that writes it, or says nothing of it, is not', () => {
  expect(
    reading(
      'containers',
      connection('connection-api-puts-jobs', 'app-api', 'store-jobs', 'access: write\n'),
      connection('connection-web-takes-jobs', 'app-web', 'store-jobs', 'access: read\n'),
      connection('connection-partner-hears-news', 'system-partner', 'resource-headlines', 'access: read\n'),
      connection('connection-api-uses-news', 'app-api', 'resource-headlines', 'access: read-write\n'),
      connection('connection-gateway-meets-news', 'app-gateway', 'resource-headlines'),
    ),
  ).toEqual(['system-partner->store-news', 'app-web->store-jobs']);
});

test('an arrow that reads a table of a database is not marked, though the same store holds a topic', () => {
  expect(reading('containers', file('resources/resource-orders.yaml', 'name: Orders\nin: store-news\nkind: table\n'), connection('connection-web-reads-orders', 'app-web', 'resource-orders', 'access: read\n'))).toEqual([]);
});

test('an arrow is not marked when it reads another kind of store, when one of its connections writes, or when the store is not drawn', () => {
  expect(reading('containers', connection('connection-web-reads-orders', 'app-web', 'store-orders', 'access: read\n'))).toEqual([]);
  expect(reading('containers', connection('connection-web-takes-jobs', 'app-web', 'store-jobs', 'access: read\n'), connection('connection-web-puts-jobs', 'app-web', 'store-jobs', 'access: write\n'))).toEqual([]);
  // At the Systems depth the queue is inside its system: the arrow ends at the system.
  expect(reading('systems', connection('connection-partner-takes-jobs', 'system-partner', 'store-jobs', 'access: read\n'))).toEqual([]);
});

test('an arrow that only reads is marked in a focused view too', () => {
  const focused = viewOf(records(JOBS, connection('connection-partner-takes-jobs', 'system-partner', 'store-jobs', 'access: read\n')), 'containers', 'system-shop');
  expect(focused.arrows.map((arrow) => [arrow.id, arrow.reads])).toEqual([['system-partner->store-jobs', true]]);
});

test('a pair with arrows both ways is never marked', () => {
  const both = view('containers', JOBS, connection('connection-web-takes-jobs', 'app-web', 'store-jobs', 'access: read\n'), connection('connection-jobs-wakes-web', 'store-jobs', 'app-web'));
  expect(both.arrows.map((arrow) => [arrow.id, arrow.back, arrow.reads])).toEqual([['app-web->store-jobs', ['connection-jobs-wakes-web'], undefined]]);
});

/** A component built into two apps of the shop, and one built into an app of the shop and one of the bank. */
const LOCKS = file('components/component-locks.yaml', 'name: Locks\nin: [app-api, app-web]\n');
const SPREAD = file('components/component-locks.yaml', 'name: Locks\nin: [app-api, app-ledger]\n');

test('a component in two apps is drawn once in each, a box of its record in each, and each connection at it is drawn at each of its boxes', () => {
  const files = [LOCKS, connection('connection-locks', 'component-locks', 'store-orders')];
  expect(boxesOf('components', ...files)).toEqual([
    'person-customer',
    'system-dns',
    'system-partner',
    '[system-shop]',
    '[app-api] in system-shop',
    'app-gateway in system-shop',
    '[app-web] in system-shop',
    'store-orders in system-shop',
    'store-sessions in app-api',
    'component-checkout in app-api',
    'component-locks@app-api in app-api',
    'component-locks@app-web in app-web',
  ]);
  expect(view('components', ...files).boxes.find((box) => box.id === 'component-locks@app-web')).toEqual({ id: 'component-locks@app-web', record: 'component-locks', host: 'app-web', kind: 'components', name: 'Locks', in: 'app-web', frame: false });
  expect(arrowsOf('components', ...files)).toEqual(['component-locks@app-api > store-orders: connection-locks', 'component-locks@app-web > store-orders: connection-locks']);
  // Lifted to each app that holds it; inside one system, no arrow at Systems.
  expect(arrowsOf('containers', ...files)).toEqual(['app-api > store-orders: connection-locks', 'app-web > store-orders: connection-locks']);
  expect(arrowsOf('systems', ...files)).toEqual([]);
});

test('a connection at a component in apps of two systems is lifted to each app, and to each system; one arrow for the same two ends, and none from a frame to what it holds', () => {
  const pays = connection('connection-pays', 'component-locks', 'system-partner');
  expect(arrowsOf('systems', ...BANK, SPREAD, pays)).toEqual(['system-bank > system-partner: connection-pays', 'system-shop > system-partner: connection-pays']);
  expect(arrowsOf('containers', ...BANK, SPREAD, pays)).toEqual(['app-api > system-partner: connection-pays', 'app-ledger > system-partner: connection-pays']);
  // Both its apps are in the shop: one arrow from the shop.
  expect(arrowsOf('systems', LOCKS, pays)).toEqual(['system-shop > system-partner: connection-pays']);
  // From the box in the API to the API is from what a frame holds to the frame; from the one in the web it is drawn.
  expect(arrowsOf('components', LOCKS, connection('connection-asks', 'component-locks', 'app-api'))).toEqual(['component-locks@app-web > app-api: connection-asks']);
});

test('a component in two apps is lit by its record in both its boxes, and by one box in that alone', () => {
  const lit = view('components', LOCKS, connection('connection-locks', 'component-locks', 'store-orders'));
  expect(litBy(lit, 'component-locks')).toEqual({
    boxes: ['system-shop', 'app-api', 'app-web', 'store-orders', 'component-locks@app-api', 'component-locks@app-web'],
    arrows: ['component-locks@app-api->store-orders', 'component-locks@app-web->store-orders'],
  });
  expect(litBy(lit, 'component-locks@app-web')).toEqual({ boxes: ['system-shop', 'app-web', 'store-orders', 'component-locks@app-web'], arrows: ['component-locks@app-web->store-orders'] });
});

test('each app that holds a component in two apps is a focus at Components, and the view of one draws the component in it alone', () => {
  const all = records(LOCKS, connection('connection-locks', 'component-locks', 'store-orders'));
  expect(focusesOf(all, 'components').map((choice) => choice.id)).toEqual(['system-shop', 'app-api', 'app-web']);
  const focused = viewOf(all, 'components', 'app-web');
  expect(boxesIn(focused)).toEqual(['[app-web]', 'store-orders', 'component-locks@app-web in app-web']);
  expect(arrowsIn(focused)).toEqual(['component-locks@app-web > store-orders: connection-locks']);
  expect(opensOf(viewOf(all, 'containers'))).toEqual(['system-shop: containers', 'app-api: components', 'app-web: components']);
});

test("on the page of a scenario a store's box holds a row for each item there, and no other box holds any", () => {
  // Two items in the orders, one in the sessions, which this view does not draw, and one in a store of no record.
  const rows = withRows(view('containers'), [{ store: 'store-orders' }, { store: 'store-orders' }, { store: 'store-sessions' }, { store: 'store-elsewhere' }]);
  expect(rows.boxes.flatMap((box) => (box.rows !== undefined ? [`${box.id}: ${box.rows}`] : []))).toEqual(['store-orders: 2']);
  expect(rows.arrows).toEqual(view('containers').arrows);
});

test("a row of a store's box lights the store and the lines that carry its Data to its table, with their ends; not the lines to the store's other tables", () => {
  const files = [
    file('resources/resource-orders.yaml', 'name: Orders\nin: store-orders\nkind: table\n'),
    file('resources/resource-lines.yaml', 'name: Lines\nin: store-orders\nkind: table\n'),
    file('data/data-order.yaml', 'name: Order\n'),
    connection('connection-api-orders', 'app-api', 'resource-orders', 'data: data-order\n'),
    connection('connection-web-orders', 'app-web', 'resource-orders', 'data: data-line\n'),
    connection('connection-gateway-lines', 'app-gateway', 'resource-lines'),
  ];
  const lit = litByItem(view('containers', ...files), records(...files), 'store-orders', 'resource-orders', 'data-order');
  expect(lit).toEqual({ boxes: ['system-shop', 'app-api', 'store-orders'], arrows: ['app-api->store-orders'] });
});

test('depth and focus skip boundaries, and a collapsed boundary leaves a badge inside the open owner', () => {
  const model = read({
    ...SIGNING,
    'group-empty': { name: 'Empty', in: 'system-signing' },
    'group-private': { name: 'Private', in: 'app-person' },
    'store-db': { name: 'DB', in: 'group-private', kind: 'database' },
    'store-stream': { name: 'Broker', in: 'group-signing', kind: 'broker' },
    'app-third': { name: 'Third', kind: 'service', in: 'group-signing' },
    'connection-a': { from: 'app-person', to: 'app-third' },
    'connection-b': { from: 'app-person', to: 'app-corporate' },
  }).records;
  expect(boxesIn(viewOf(model, 'systems'))).toEqual(['system-signing']);
  const containers = boxesIn(viewOf(model, 'containers'));
  expect(containers).toContain('store-stream in group-signing');
  expect(containers).toContain('app-person in group-signing');
  expect(containers.join()).not.toMatch(/private|store-db|crypto|empty/);
  const all = viewOf(model, 'components');
  expect(all.boxes.find((b) => b.id === 'store-db')).toMatchObject({ in: 'app-person', badge: { id: 'group-private', name: 'Private' } });
  expect(all.boxes.filter((b) => b.record === 'component-kms').map((b) => [b.id, b.in, b.host])).toEqual([
    ['component-kms@app-person', 'group-person-crypto', 'app-person'], ['component-kms@app-corporate', 'group-corporate-crypto', 'app-corporate'],
  ]);
  expect(focusesOf(model, 'components').map((f) => f.id)).toEqual(['system-signing', 'app-corporate', 'app-person']);
  expect(focusFor(model, 'containers', 'app-person')).toBe('system-signing');
  const focus = viewOf(model, 'components', 'app-person');
  expect(focus.boxes.filter((b) => b.in === undefined).map((b) => b.id).sort()).toEqual(['app-corporate', 'app-person', 'app-third']);
  expect(focus.boxes.some((b) => b.badge?.id === 'group-signing' || b.id === 'group-signing')).toBe(false);
  expect(focus.arrows).toHaveLength(2);
  expect(focus.boxes.find((b) => b.record === 'component-kms')?.id).toBe('component-kms@app-person');
});

test.each(['nested', 'misnamed'])('a %s group keeps its member under the app and the app in the focus menu', (fault) => {
  const nested = fault === 'nested';
  const model = read({
    'system-shop': { name: 'Shop' },
    'app-api': { name: 'API', kind: 'service', in: 'system-shop' },
    ...(nested
      ? { 'group-inner': { name: 'Inner', in: 'group-outer' }, 'group-outer': { name: 'Outer', in: 'app-api' } }
      : { 'groups/kernel.yaml': { name: 'Kernel', in: 'app-api' } }),
    'component-cart': { name: 'Cart', in: nested ? 'group-inner' : 'kernel' },
  });
  expect(model.problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual([nested ? 'group-in' : 'group-id']);
  const view = viewOf(model.records, 'components');
  expect(view.boxes.find((box) => box.id === 'component-cart')?.in).toBe('app-api');
  expect(view.boxes.find((box) => box.id === 'app-api')).toMatchObject({ frame: true, in: 'system-shop' });
  expect(focusesOf(model.records, 'components').map((choice) => choice.id)).toEqual(['system-shop', 'app-api']);
});

test('one visible member keeps its app and its arrow even when both group levels are badges', () => {
  const m = read({
    'system-signing': SIGNING['system-signing'],
    'group-signing': SIGNING['group-signing'],
    'app-person': SIGNING['app-person'],
    'group-person-crypto': SIGNING['group-person-crypto'],
    'component-auth': SIGNING['component-auth'],
    'component-kms': { name: 'Keys', in: 'group-person-crypto' },
    'connection-ask': { from: 'component-auth', to: 'component-kms' },
  }).records;
  const result = viewOf(m, 'components');
  expect(result.boxes.find((b) => b.id === 'app-person')).toMatchObject({ frame: true, in: 'system-signing', badge: { id: 'group-signing' } });
  expect(result.boxes.find((b) => b.id === 'component-kms')).toMatchObject({ frame: false, in: 'app-person', badge: { id: 'group-person-crypto' } });
  expect(arrowsIn(result)).toEqual(['component-auth > component-kms: connection-ask']);
});

test('Overview lifts both placements of a shared component to their own apps and keeps only the used stores and groups', () => {
  const { records } = read({
    ...SIGNING,
    'system-cloud': { name: 'Cloud', external: true },
    'person-operator': { name: 'Operator' },
    'store-db': { name: 'Keys', kind: 'database', in: 'system-signing' },
    'store-spare': { name: 'Spare', kind: 'database', in: 'system-signing' },
    'connection-cloud': { from: 'component-kms', to: 'system-cloud' },
    'connection-keys': { from: 'component-kms', to: 'store-db', access: 'read' },
    'flow-refresh': { name: 'Refresh', at: 'component-kms', send: { 'connection-cloud': [] } },
    'flow-read': { name: 'Read', at: 'component-kms', read: { 'connection-keys': [] } },
    'feature-sign': { name: 'Sign' },
    'scenario-sign': { name: 'Sign', feature: 'feature-sign', trigger: { name: 'Start', by: 'person-operator' }, steps: [
      { flow: 'flow-refresh', in: 'app-person', id: 'personal' },
      { flow: 'flow-refresh', in: 'app-corporate', id: 'business' },
      { flow: 'flow-read', in: 'app-corporate', on: { ok: 'done' } },
    ], ends: { done: { name: 'Signed.' } } },
  });
  const full = scenarioView(records, 'scenario-sign');
  const view = scenarioView(records, 'scenario-sign', 'containers');
  expect(full.boxes.filter((box) => box.record === 'component-kms')).toHaveLength(2);
  expect(view.boxes.map((box) => box.id).sort()).toEqual(['app-corporate', 'app-person', 'group-signing', 'person-operator', 'store-db', 'system-cloud', 'system-signing']);
  expect(view.boxes.find((box) => box.id === 'group-signing')?.frame).toBe(true);
  expect(view.boxes.every((box) => box.rows === undefined)).toBe(true);
  const lit = pathLight(view, [{ host: 'app-corporate', connections: ['connection-cloud', 'connection-keys'] }]);
  expect(lit?.arrows.sort()).toEqual(['app-corporate->store-db', 'app-corporate->system-cloud']);
  expect(lit?.boxes).not.toContain('app-person');
  expect(pathLight(view, [{ host: 'app-person', connections: [] }])).toEqual({ boxes: ['app-person', 'group-signing', 'system-signing'], arrows: [] });
});

test('Overview closes the app around private stores while keeping a shared store and active host visible', () => {
  const { records, problems } = read({
    'system-files': { name: 'Files' },
    'app-client': { name: 'Client', kind: 'service', in: 'system-files' },
    'group-local': { name: 'Local', in: 'app-client' },
    'store-index': { name: 'Index', kind: 'database', in: 'group-local' },
    'store-folder': { name: 'Folder', kind: 'files', in: 'app-client' },
    'store-directory': { name: 'Directory', kind: 'database', in: 'system-files' },
    'connection-index': { from: 'app-client', to: 'store-index', access: 'read' },
    'connection-folder': { from: 'app-client', to: 'store-folder', access: 'read' },
    'connection-directory': { from: 'app-client', to: 'store-directory', access: 'write' },
    'flow-index': { name: 'Read the index', at: 'app-client', read: { 'connection-index': [] } },
    'flow-scan': { name: 'Scan', at: 'app-client', read: { 'connection-folder': [] } },
    'flow-publish': { name: 'Publish', at: 'app-client', update: { 'connection-directory': [] } },
    'feature-share': { name: 'Share' },
    'scenario-share': { name: 'Share', feature: 'feature-share', trigger: { name: 'A file changed' }, steps: [
      { stage: 'Publish changes' }, 'flow-index', 'flow-scan', { flow: 'flow-publish', on: { ok: 'done' } },
    ], ends: { done: { name: 'Published.' } } },
  });
  expect(problems.filter((p) => p.severity === 'error')).toEqual([]);
  const full = scenarioView(records, 'scenario-share');
  expect(full.boxes.map((box) => box.id)).toEqual(expect.arrayContaining(['store-index', 'store-folder']));
  const overview = scenarioView(records, 'scenario-share', 'containers');
  expect(boxesIn(overview)).toEqual(boxesIn(viewOf(records, 'containers')));
  expect(boxesIn(overview)).toEqual(['[system-files]', 'app-client in system-files', 'store-directory in system-files']);
  expect(arrowsIn(overview)).toEqual(['app-client > store-directory: connection-directory']);
  expect(pathLight(overview, [{ host: 'app-client', connections: ['connection-index'] }])).toEqual({ boxes: ['app-client', 'system-files'], arrows: [] });
});
