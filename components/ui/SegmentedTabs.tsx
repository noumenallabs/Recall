import Link from 'next/link';
import type {ReactNode} from 'react';
import {cx} from './cx';
import {RadioGroup} from './RadioGroup';

export type SegmentedTabsSize = 'default' | 'compact';

export type SegmentedTabButtonItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  count?: ReactNode;
  disabled?: boolean;
};

export type SegmentedTabLinkItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  href: string;
  count?: ReactNode;
};

type BaseProps = {
  label: string;
  size?: SegmentedTabsSize;
  className?: string;
};

export type SegmentedTabsProps<T extends string = string> = BaseProps &
  (
    | {
        mode: 'tablist' | 'radiogroup';
        items: ReadonlyArray<SegmentedTabButtonItem<T>>;
        value: T;
        onChange: (value: T) => void;
      }
    | {
        mode: 'nav';
        items: ReadonlyArray<SegmentedTabLinkItem<T>>;
        value: T;
      }
  );

export function SegmentedTabs<T extends string = string>(props: SegmentedTabsProps<T>) {
  const {label, size = 'default', className, value} = props;
  const trackClass = cx('ui-segmented', size === 'compact' && 'ui-segmented--compact', className);

  if (props.mode === 'nav') {
    return (
      <nav aria-label={label} className={trackClass}>
        {props.items.map((item) => {
          const active = item.id === value;
          return (
            <Link
              key={item.id}
              href={item.href}
              className="ui-segmented__item"
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'page' : undefined}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="ui-segmented__count ui-num">{item.count}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    );
  }

  if (props.mode === 'radiogroup') {
    const itemIds = props.items.map((item) => item.id);
    return (
      <RadioGroup
        options={itemIds}
        value={value}
        onChange={props.onChange}
        aria-label={label}
        className={trackClass}
      >
        {({index, checked, optionProps}) => {
          const item = props.items[index];
          return (
            <button
              key={item.id}
              type="button"
              {...optionProps}
              disabled={item.disabled}
              className="ui-segmented__item"
              data-active={checked ? 'true' : undefined}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="ui-segmented__count ui-num">{item.count}</span>
              ) : null}
            </button>
          );
        }}
      </RadioGroup>
    );
  }

  return (
    <div role={props.mode} aria-label={label} className={trackClass}>
      {props.items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-current={active ? 'page' : undefined}
            disabled={item.disabled}
            className="ui-segmented__item"
            data-active={active ? 'true' : undefined}
            onClick={() => props.onChange(item.id)}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span className="ui-segmented__count ui-num">{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
