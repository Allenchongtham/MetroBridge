import type { ReactNode } from 'react';

interface PanelShellProps {
  breadcrumb: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** Right-panel frame: breadcrumb header, scrolling body, optional sticky footer. */
export function PanelShell({ breadcrumb, actions, children, footer }: PanelShellProps) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-sec">
          {breadcrumb}
        </div>
        {actions}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
      {footer && <div className="shrink-0 border-t border-line bg-elevated/60 p-3.5">{footer}</div>}
    </>
  );
}
