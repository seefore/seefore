import type { ReactNode } from 'react';
import { Section, SectionStack } from '../parts/panels.tsx';
import { LargeTitle, useTitle } from '../parts/titles.tsx';

/** A page of the demo: its title, then its groups. */
export function Gallery({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title);
  return (
    <>
      <LargeTitle>{title}</LargeTitle>
      <SectionStack>{children}</SectionStack>
    </>
  );
}

/** One part, or one kind of value of the theme: its name, as the head of a group of a list, then its examples on a grid. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title} large>
      <div className="demo-grid">{children}</div>
    </Section>
  );
}

/**
 * One example: what it shows in a few words, over the part as the page draws it, in a plain block
 * so that the part flows as it does on a page. A wide one takes the whole row.
 */
export function Example({ name, wide, children }: { name: string; wide?: boolean; children?: ReactNode }) {
  return (
    <figure className={wide ? 'demo-example demo-wide' : 'demo-example'}>
      <figcaption className="demo-name">{name}</figcaption>
      <div>{children}</div>
    </figure>
  );
}
