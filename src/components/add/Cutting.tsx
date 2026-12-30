import s from './Add.module.css';

const DOWNLOAD_MB = 91;

export default function Cutting({ preview, progress }: { preview: string; progress?: number }) {
  const downloading = progress !== undefined && progress < 1;
  return (
    <div className={s.cutting} role="status">
      <div className={s.scan}>
        <img src={preview} alt="" />
        <i />
      </div>
      <h1>{downloading ? 'Getting the scissors' : 'Cutting it out'}</h1>
      {downloading ? (
        <>
          <progress value={progress} />
          <p>
            Downloading the cut-out tool, {Math.round(progress * DOWNLOAD_MB)} of {DOWNLOAD_MB} MB. This happens once,
            and then it works offline.
          </p>
        </>
      ) : (
        <p>Your photo stays on this device.</p>
      )}
    </div>
  );
}
