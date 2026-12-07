import { useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { NameOf, Problems, useModel } from './common.tsx';
import { List, RecordRow } from './models.tsx';
import { KindTile } from './parts/kinds.tsx';
import { Missing } from './parts/links.tsx';
import { EmptyState, Section, SectionStack, TextPanel } from './parts/panels.tsx';
import { RowDot } from './parts/steps.tsx';
import { Crumbs, LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';

const COLS = 'minmax(0, 1fr) 200px';
const LIST = { to: '/features', title: 'Features' };

/** The list of features, `/features`: each feature with its scenarios under it, then the scenarios of no feature that is there, a hidden one among them. */
export function FeaturesList() {
  useTitle('Features');
  const { answer, catalogue, line } = useModel();
  if (answer === undefined || catalogue === undefined) return line;
  const features = catalogue.of('features');
  const homeless = catalogue.of('scenarios').filter((scenario) => catalogue.record(String(scenario.fields.feature))?.kind !== 'features');
  return (
    <>
      <LargeTitle>Features</LargeTitle>
      {features.length + homeless.length === 0 ? (
        <EmptyState title="No features yet.">
          A feature names what the system does for someone; its scenarios walk through it.
        </EmptyState>
      ) : (
        <List label="Features" empty="" heading={['Feature and its scenarios', 'Journeys']} cols={COLS}>
          {[
            ...features.flatMap((feature) => [
              <RecordRow key={feature.id} record={feature} catalogue={catalogue} cols={COLS} strong cells={['']} />,
              ...catalogue.scenariosOf(feature.id).map((scenario) => <ScenarioRow key={scenario.id} scenario={scenario} catalogue={catalogue} walks={answer.walks} depth={1} />),
            ]),
            ...homeless.map((scenario) => <ScenarioRow key={scenario.id} scenario={scenario} catalogue={catalogue} walks={answer.walks} depth={0} />),
          ]}
        </List>
      )}
    </>
  );
}

/** How many scenarios enter a hidden one, in words: it has no journeys of its own. */
function enteredWords(catalogue: Catalogue, scenario: ModelRecord): string {
  const count = new Set(catalogue.stepsOf(scenario.id).map((step) => step.scenario.id)).size;
  return count === 0 ? 'Entered from none' : `Entered from ${count} ${count === 1 ? 'scenario' : 'scenarios'}`;
}

/** A scenario's row: its name, how many journeys it has, or for a hidden one how many scenarios enter it, and a red dot where a journey breaks a rule. */
function ScenarioRow({ scenario, catalogue, walks, depth }: { scenario: ModelRecord; catalogue: Catalogue; walks: ModelAnswer['walks']; depth: number }) {
  const walk = walks?.[scenario.id];
  const count = walk?.journeys.length ?? 0;
  const words = scenario.fields.hidden === true && walk === undefined ? enteredWords(catalogue, scenario) : walk === undefined ? 'Not walked' : count === 0 ? 'No journeys' : `${count} ${count === 1 ? 'journey' : 'journeys'}`;
  const breaks = (walk?.broken.length ?? 0) > 0;
  return <RecordRow record={scenario} catalogue={catalogue} cols={COLS} depth={depth} marks={breaks ? <RowDot /> : undefined} cells={[words]} />;
}

/** The page of a feature, `/features/<id>`: its description, its scenarios, and its problems. */
export function FeaturePage() {
  const { id = '' } = useParams();
  const { answer, catalogue, crumbs, line } = useModel();
  const feature = catalogue?.record(id);
  useTitle(feature?.kind === 'features' ? catalogue?.nameOf(id) ?? id : 'Features');
  if (answer === undefined || catalogue === undefined) return line;
  if (feature?.kind !== 'features') return <Missing list={LIST} />;
  const scenarios = catalogue.scenariosOf(id);
  return (
    <>
      <Crumbs into={crumbs} trail={[LIST]} here={catalogue.nameOf(id)} />
      <TitleRow tile={<KindTile kind="features" size="sm" />} title={<NameOf record={feature} />} />
      <SectionStack>
        {typeof feature.fields.description === 'string' && <TextPanel>{feature.fields.description}</TextPanel>}
        <Problems answer={answer} file={feature.file} />
        <Section title="Scenarios">
          <List label="Scenarios" empty="No scenario walks through it yet." heading={['Scenario', 'Journeys']} cols={COLS}>
            {scenarios.map((scenario) => (
              <ScenarioRow key={scenario.id} scenario={scenario} catalogue={catalogue} walks={answer.walks} depth={0} />
            ))}
          </List>
        </Section>
      </SectionStack>
    </>
  );
}
