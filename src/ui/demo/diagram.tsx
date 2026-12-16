// The page of the demo that shows the parts the diagram is drawn from, each by itself and outside
// React Flow, at the size the layout gives it: a box of each kind, closed with its stack, and a
// store's box with its rows in each mark and each state; a frame; the band of a zone; the halo of
// a line; the label at the mouse; and the field with nothing to draw, while it is laid out, and
// when it could not be. What only React Flow draws stands last, in diagrams of the sample: a box
// and a line picked, what they join lit and the rest faint, the heads of the lines and the zoom
// column. The whole diagram, which a click picks on, has the page before this one.
import type { ReactNode } from 'react';
import { catalogueOf } from '../../model/catalogue.ts';
import { viewOf } from '../../model/view.ts';
import type { Box, View } from '../../model/view.ts';
import { Diagram, kindWords } from '../diagram.tsx';
import { heightFor, SIZES } from '../layout.ts';
import { FrameBox, ThingBox, ZoneBand } from '../parts/boxes.tsx';
import type { Row } from '../parts/boxes.tsx';
import { CanvasCaption, CanvasEmpty, LineHalo, MouseLabel } from '../parts/field.tsx';
import { CanvasFrame, EmptyState } from '../parts/panels.tsx';
import { Example, Gallery, Group } from './gallery.tsx';
import { SAMPLE } from './sample.ts';

const catalogue = catalogueOf(SAMPLE.records);
const SYSTEMS = viewOf(SAMPLE.records, 'systems');
const CONTAINERS = viewOf(SAMPLE.records, 'containers');
const COMPONENTS = viewOf(SAMPLE.records, 'components');
/** A box of the sample in a view, which has it. */
const boxIn = (view: View, id: string): Box => view.boxes.find((box) => box.id === id) as Box;

/** The size of a frame and of a band, as ELK might make it to hold a few boxes. */
const ROOM = { width: 480, height: 200 };
/** The longest name of the sample. */
const LONG = catalogue.nameOf('flow-refund-no-show');

/** A part at the size the diagram gives it: React Flow sets the size of what holds it. */
function Sized({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return <div className="demo-drawing"><div style={{ width, height }}>{children}</div></div>;
}

/** The box of a thing of the sample, at the least size of its kind, taller to hold its rows, as the layout makes it. */
function Thing({ box, inside, rows, name }: { box: Box; inside?: string; rows?: readonly Row[]; name?: string }) {
  const size = SIZES[box.kind] ?? { width: 200, height: 84 };
  return (
    <Sized width={size.width} height={heightFor(size.height, rows?.length ?? 0)}>
      <ThingBox id={box.id} kind={box.kind} name={name ?? box.name} words={kindWords(box)} inside={inside} rows={rows} />
    </Sized>
  );
}

/** The names of the sample's Data, one for each look a row can have, with the look in words. */
const LOOKS: readonly Pick<Row, 'look' | 'did' | 'name'>[] = [
  { look: 'untouched', did: 'not touched yet', name: catalogue.nameOf('data-route') },
  { look: 'stored', did: 'stored', name: catalogue.nameOf('data-ride') },
  { look: 'read', did: 'only read', name: catalogue.nameOf('data-hold') },
  { look: 'taken-out', did: 'taken out', name: catalogue.nameOf('data-ride') },
];
/** A row in each look, each with the marks given. */
const rowsWith = (marks: Pick<Row, 'lit' | 'changed' | 'picked'>): Row[] => LOOKS.map(({ look, did, name }) => ({ key: `store-db|${look}`, name, look, did, ...marks }));
/** The marks a row can have besides its look, each alone and the two a step gives together. */
const MARKS: readonly { name: string; marks: Pick<Row, 'lit' | 'changed' | 'picked'> }[] = [
  { name: 'each look, at rest', marks: {} },
  { name: 'lit: the current step acts on it', marks: { lit: true } },
  { name: 'changed by the last result', marks: { changed: true } },
  { name: 'lit and changed', marks: { lit: true, changed: true } },
  { name: 'picked: its panel is open', marks: { picked: true } },
];

/** A line of the sample, picked. */
const LINE = 'app-api->app-matching';

/** Do nothing, for a pick shown here. */
const nothing = () => undefined;

/** The parts of the diagram, each by itself; then a box and a line picked, in diagrams of the sample. */
export function DiagramPartsPage() {
  return (
    <Gallery title="Parts of the diagram">
      <Group title="ThingBox, of each kind">
        <Example name="a person">
          <Thing box={boxIn(SYSTEMS, 'person-rider')} />
        </Example>
        <Example name="an external system">
          <Thing box={boxIn(SYSTEMS, 'system-payment')} />
        </Example>
        <Example name="a system, closed: it has containers inside">
          <Thing box={boxIn(SYSTEMS, 'system-rides')} inside="Has containers inside" />
        </Example>
        <Example name="an app, closed: it has components inside">
          <Thing box={boxIn(CONTAINERS, 'app-matching')} inside="Has components inside" />
        </Example>
        <Example name="an app">
          <Thing box={boxIn(CONTAINERS, 'app-api')} />
        </Example>
        <Example name="a store">
          <Thing box={boxIn(CONTAINERS, 'store-cache')} />
        </Example>
        <Example name="a component">
          <Thing box={boxIn(COMPONENTS, 'component-finder')} />
        </Example>
        <Example name="a very long name">
          <Thing box={boxIn(COMPONENTS, 'component-finder')} name={LONG} />
        </Example>
      </Group>
      <Group title="ThingBox, a store's box with its rows">
        {MARKS.map(({ name, marks }) => (
          <Example key={name} name={name}>
            <Thing box={boxIn(CONTAINERS, 'store-db')} rows={rowsWith(marks)} />
          </Example>
        ))}
        <Example name="a very long name">
          <Thing box={boxIn(CONTAINERS, 'store-db')} rows={[{ key: 'store-db|long', name: LONG, look: 'read', did: 'only read' }]} />
        </Example>
      </Group>
      <Group title="FrameBox">
        <Example name="an opened system" wide>
          <Sized {...ROOM}>
            <FrameBox id="system-rides" kind="systems" name={catalogue.nameOf('system-rides')} words={kindWords(boxIn(CONTAINERS, 'system-rides'))} />
          </Sized>
        </Example>
        <Example name="an opened app" wide>
          <Sized {...ROOM}>
            <FrameBox id="app-matching" kind="apps" name={catalogue.nameOf('app-matching')} words={kindWords(boxIn(COMPONENTS, 'app-matching'))} />
          </Sized>
        </Example>
      </Group>
      <Group title="ZoneBand">
        <Example name="our systems, at the Systems depth" wide>
          <Sized {...ROOM}>
            <ZoneBand title="Our systems" />
          </Sized>
        </Example>
      </Group>
      <Group title="LineHalo">
        <Example name="alone: the line over it and its heads are React Flow's, in the diagrams below" wide>
          <Sized width={ROOM.width} height={24}>
            <svg width={ROOM.width} height={24} aria-hidden="true">
              <LineHalo path={`M0,12 L${ROOM.width},12`} />
            </svg>
          </Sized>
        </Example>
      </Group>
      <Group title="MouseLabel">
        <Example name="over a line">
          <div className="demo-place">
            <MouseLabel words={[`${catalogue.nameOf('person-rider')} → ${catalogue.nameOf('app-rider')}`]} />
          </div>
        </Example>
        <Example name="over a box, while the names are small">
          <div className="demo-place">
            <MouseLabel words={[catalogue.nameOf('store-db'), kindWords(boxIn(CONTAINERS, 'store-db'))]} />
          </div>
        </Example>
        <Example name="a very long name">
          <div className="demo-place">
            <MouseLabel words={[`${LONG} → ${catalogue.nameOf('store-db')}`]} />
          </div>
        </Example>
      </Group>
      <Group title="CanvasEmpty and CanvasCaption, on the field">
        <Example name="nothing to draw">
          <CanvasFrame label="Architecture diagram">
            <CanvasEmpty>
              <EmptyState bare title="Nothing to draw yet." />
            </CanvasEmpty>
          </CanvasFrame>
        </Example>
        <Example name="laying out">
          <CanvasFrame label="Architecture diagram">
            <CanvasEmpty>
              <CanvasCaption>Laying out…</CanvasCaption>
            </CanvasEmpty>
          </CanvasFrame>
        </Example>
        <Example name="could not be laid out">
          <CanvasFrame label="Architecture diagram">
            <CanvasEmpty>
              <CanvasCaption failed>The diagram could not be laid out.</CanvasCaption>
            </CanvasEmpty>
          </CanvasFrame>
        </Example>
      </Group>
      <Group title="In React Flow: what is picked, lit and not lit, the heads of the lines and the zoom column">
        <Example name={`a box picked, ${catalogue.nameOf('app-matching')}: it and what it joins are lit, the rest is faint`} wide>
          <Diagram view={CONTAINERS} depth="containers" picked="app-matching" onPick={nothing} />
        </Example>
        <Example name={`a line picked, ${catalogue.nameOf('app-api')} to ${catalogue.nameOf('app-matching')}, with its heads`} wide>
          <Diagram view={CONTAINERS} depth="containers" picked={LINE} onPick={nothing} />
        </Example>
      </Group>
    </Gallery>
  );
}
