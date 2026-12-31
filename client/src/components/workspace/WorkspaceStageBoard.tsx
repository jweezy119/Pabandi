import type { ReactNode } from 'react';
import type { WorkspaceStageDef } from '../../config/verticalWorkspaces';

export interface WorkspaceBoardItem {
  id: string;
  stage: string;
  title: string;
  subtitle?: string;
  meta?: string;
  amountLabel?: string;
  badge?: { label: string; color?: string; bg?: string; border?: string };
  raw: any;
}

export interface WorkspaceStageBoardProps {
  stages: WorkspaceStageDef[];
  items: WorkspaceBoardItem[];
  activeStageFilter: string;
  searchQuery: string;
  onStageFilterChange: (stage: string) => void;
  onSearchChange: (value: string) => void;
  onSelectItem: (item: WorkspaceBoardItem) => void;
  onMoveStage?: (item: WorkspaceBoardItem, nextStage: string) => void;
  renderCardFooter?: (item: WorkspaceBoardItem) => ReactNode;
  emptyLabel?: string;
}

export default function WorkspaceStageBoard({
  stages,
  items,
  activeStageFilter,
  searchQuery,
  onStageFilterChange,
  onSearchChange,
  onSelectItem,
  onMoveStage,
  renderCardFooter,
  emptyLabel = 'No items in this stage',
}: WorkspaceStageBoardProps) {
  const q = searchQuery.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (activeStageFilter !== 'all' && item.stage !== activeStageFilter) return false;
    if (!q) return true;
    return `${item.title} ${item.subtitle ?? ''} ${item.meta ?? ''}`.toLowerCase().includes(q);
  });

  const visibleStages = activeStageFilter === 'all' ? stages : stages.filter((s) => s.key === activeStageFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by stage">
          <button
            type="button"
            role="tab"
            aria-selected={activeStageFilter === 'all'}
            onClick={() => onStageFilterChange('all')}
            className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
              activeStageFilter === 'all'
                ? 'border-[var(--salon-teal)] bg-[var(--salon-teal)] text-white'
                : 'border-[var(--salon-line)] bg-[var(--salon-surface)] text-[var(--salon-ink)]'
            }`}
          >
            All ({items.length})
          </button>
          {stages.map((st) => {
            const count = items.filter((i) => i.stage === st.key).length;
            const active = activeStageFilter === st.key;
            return (
              <button
                key={st.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onStageFilterChange(st.key)}
                className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--salon-teal)] bg-[var(--salon-teal)] text-white'
                    : 'border-[var(--salon-line)] bg-[var(--salon-surface)] text-[var(--salon-ink)]'
                }`}
              >
                {st.label} ({count})
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search…"
          aria-label="Search board"
          className="min-h-[42px] w-full sm:w-64 rounded-xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] px-3.5 text-sm text-[var(--salon-ink)]"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {visibleStages.map((stage, stageIdx) => {
          const colItems = filtered.filter((i) => i.stage === stage.key);
          const nextStage = stages[stageIdx + 1];
          return (
            <section
              key={stage.key}
              className="salon-card p-4 flex flex-col gap-3 min-w-0"
              data-stage-column={stage.key}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="salon-category-pill"
                  style={{ background: stage.bg, color: stage.color, borderColor: stage.border }}
                >
                  <span className="salon-category-dot" style={{ background: stage.color }} aria-hidden="true" />
                  {stage.label}
                </span>
                <span className="text-xs font-mono font-bold text-[var(--salon-muted)]">{colItems.length}</span>
              </div>

              {stage.nextStep ? (
                <p className="text-[11px] text-[var(--salon-muted)] -mt-1">{stage.nextStep}</p>
              ) : null}

              {colItems.length === 0 ? (
                <p className="text-xs text-[var(--salon-muted)] py-4 text-center border border-dashed border-[var(--salon-line)] rounded-xl">
                  {emptyLabel}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {colItems.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-3.5 space-y-2 transition-shadow hover:shadow-md"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="w-full text-left space-y-1 focus:outline-none"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-[var(--salon-ink)] leading-snug">{item.title}</h3>
                          {item.amountLabel ? (
                            <span className="font-mono text-xs font-bold text-[var(--salon-teal)] shrink-0">
                              {item.amountLabel}
                            </span>
                          ) : null}
                        </div>
                        {item.subtitle ? (
                          <p className="text-xs text-[var(--salon-muted)]">{item.subtitle}</p>
                        ) : null}
                        {item.meta ? (
                          <p className="text-[11px] text-[var(--salon-muted)]">{item.meta}</p>
                        ) : null}
                      </button>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[var(--salon-line)]">
                        {item.badge ? (
                          <span
                            className="salon-category-pill text-[11px]"
                            style={{
                              background: item.badge.bg || '#f8fafc',
                              color: item.badge.color || '#334155',
                              borderColor: item.badge.border || '#cbd5e1',
                            }}
                          >
                            {item.badge.label}
                          </span>
                        ) : <span />}

                        <div className="flex items-center gap-1.5">
                          {renderCardFooter ? renderCardFooter(item) : null}
                          {onMoveStage && nextStage ? (
                            <button
                              type="button"
                              onClick={() => onMoveStage(item, nextStage.key)}
                              className="min-h-[32px] rounded-lg border border-[var(--salon-line)] px-2.5 text-[11px] font-semibold text-[var(--salon-ink)] hover:bg-black/5"
                            >
                              → {nextStage.label}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
