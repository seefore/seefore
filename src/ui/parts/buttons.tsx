// Buttons: a button, a link that looks like one, and the pill that holds a few of them. A
// button has two looks, plain and edged, in three sizes; it may be on, as Facts is while its list is
// open, and where it cannot be used it is not dimmed, but its label and icon are in the faint ink.
import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { join } from './classes.ts';

/** How a button looks: plain, with no fill and no edge; or edged, with a hairline on the raised fill. */
export type ButtonLook = 'plain' | 'edged';

/**
 * How a button looks and how big it is: the usual size where none is given, small, or an icon
 * alone. An icon alone says nothing in words, so it must have a name, its aria-label.
 */
type Look = { look?: ButtonLook } & ({ size?: 'small' } | { size: 'icon'; 'aria-label': string });

const buttonClass = (look: ButtonLook | undefined, size: 'small' | 'icon' | undefined, className: string | undefined): string =>
  join('button', `button-${look ?? 'plain'}`, size !== undefined && `button-${size}`, className);

/**
 * A button, a pill, plain unless edged. Where `on` is given it is a button that stays pressed
 * while it is on, as Facts is, and a screen reader is told whether it is.
 */
export function Button({ look, size, on, className, ...props }: ComponentProps<'button'> & Look & { on?: boolean }) {
  return <button type="button" className={buttonClass(look, size, className)} aria-pressed={on} {...props} />;
}

/** A link to a page that looks like a button. */
export function ButtonLink({ look, size, className, ...props }: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClass(look, size, className)} {...props} />;
}

/** A pill of controls on the raised fill, such as the top row's arrows. */
export function Pill({ className, ...props }: ComponentProps<'div'>) {
  return <div className={join('pill', className)} {...props} />;
}
