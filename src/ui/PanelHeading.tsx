import { PanelIcon } from './PanelIcon';

export function PanelHeading({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="panel-heading">
      <h2>{title}</h2>
      <button type="button" className="panel-heading-close" title="Закрыть" aria-label="Закрыть" onClick={onClose}>
        <PanelIcon name="cross" />
      </button>
    </div>
  );
}
