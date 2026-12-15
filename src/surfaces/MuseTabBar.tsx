import {
  memo,
  startTransition,
  useCallback,
  useLayoutEffect,
  useOptimistic,
  useRef,
} from 'react';
import { TabBar } from '@lenso/ui/tab-bar';
import * as stylex from '@stylexjs/stylex';
import { Compass, House, Shirt, Sparkles, UserRound } from 'lucide-react';
import type { Muse2Tab } from '../types/muse2.ts';

const TABS: ReadonlyArray<{
  value: Muse2Tab;
  label: string;
  Icon: typeof House;
  featured?: boolean;
}> = [
  { value: 'today', label: '今日', Icon: House },
  { value: 'discover', label: '发现', Icon: Compass },
  { value: 'lumi', label: 'Lumi', Icon: Sparkles, featured: true },
  { value: 'wardrobe', label: '衣橱', Icon: Shirt },
  { value: 'profile', label: '我的', Icon: UserRound },
];

const styles = stylex.create({
  navigation: { width: '100%' },
});

export interface MuseTabBarProps {
  current: Muse2Tab;
  onNavigate: (tab: Muse2Tab) => void;
  collapsed?: boolean;
}

export function MuseTabBar({ current, onNavigate, collapsed = false }: MuseTabBarProps) {
  const actionRef = useRef(onNavigate);
  useLayoutEffect(() => {
    actionRef.current = onNavigate;
  }, [onNavigate]);

  const [selection, select] = useOptimistic(current);
  const handleNavigate = useCallback(
    (tab: Muse2Tab) => {
      startTransition(() => {
        select(tab);
        actionRef.current(tab);
      });
    },
    [select],
  );

  return <MuseTabBarSurface current={selection} onNavigate={handleNavigate} collapsed={collapsed} />;
}

const MuseTabBarSurface = memo(function MuseTabBarSurface({
  current,
  onNavigate,
  collapsed,
}: {
  current: Muse2Tab;
  onNavigate: (tab: Muse2Tab) => void;
  collapsed: boolean;
}) {
  return (
    <div
      className={`muse-tabbar-dock has-ai muse2-dock${collapsed ? ' is-collapsed' : ''}`}
      aria-hidden={collapsed || undefined}
    >
      <TabBar
        aria-label="MUSE 主导航"
        layout="phone"
        lift={8}
        xstyle={styles.navigation}
      >
        <TabBar.Group>
          {TABS.map(({ value, label, Icon, featured }) => (
            <TabBar.Link
              key={value}
              href={`?screen=${value}`}
              isCurrent={current === value}
              icon={
                <Icon
                  className={featured ? 'muse-ai-tab-icon muse2-lumi-badge-icon' : undefined}
                  size={21}
                  strokeWidth={current === value ? 2.1 : 1.7}
                />
              }
              onClick={(event) => {
                event.preventDefault();
                onNavigate(value);
              }}
            >
              {label}
            </TabBar.Link>
          ))}
        </TabBar.Group>
      </TabBar>
    </div>
  );
});
