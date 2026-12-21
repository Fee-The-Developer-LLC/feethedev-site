'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps } from 'react';

import { stageFiles } from '@/lib/portal/media';
import type { ActionResult } from '@/lib/portal/shared';
import { uploadPortalFile } from '@/lib/portal/upload-client';

import { PortalForm } from './PortalForm';

type Props = Omit<ComponentProps<typeof PortalForm>, 'action'> & {
  /** Name of the file input in `children`. */
  fileField: string;
  uploadedBy: 'client' | 'studio';
  /**
   * Saves the record the files belong to (a change request) before they are
   * sent, and returns its id. Files are optional when this is set.
   */
  saveFirst?: (form: FormData) => Promise<ActionResult>;
};

/**
 * A PortalForm that also sends files. Each file goes to
 * /api/portal/uploads/[id] in parts. If some fail, submitting again resends
 * only those: files keep the same id until the whole form succeeds.
 */
export function PortalUploadForm({
  fileField,
  uploadedBy,
  saveFirst,
  busyLabel = 'Uploading…',
  ...form
}: Props) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const fileIds = useRef(new Map<string, string>());

  async function submit(data: FormData): Promise<ActionResult> {
    const files = data
      .getAll(fileField)
      .filter((entry): entry is File => entry instanceof File && !!entry.name);
    data.delete(fileField);

    if (files.length === 0 && !saveFirst) {
      return { ok: false, message: 'Choose at least one file.' };
    }
    const { problems } = stageFiles(files, []);
    if (problems.length > 0) {
      return { ok: false, message: problems.map((p) => p.message).join(' ') };
    }

    let saved: ActionResult | null = null;
    if (saveFirst) {
      data.set('fileCount', String(files.length));
      saved = await saveFirst(data);
      if (!saved.ok || files.length === 0) return saved;
    }

    const projectId = String(data.get('projectId') ?? '');
    const total = files.reduce((sum, file) => sum + file.size, 0);
    const failures: string[] = [];
    let before = 0;
    for (const [index, file] of files.entries()) {
      const identity = [
        data.get('submissionId'),
        projectId,
        index,
        file.name,
        file.size,
        file.lastModified,
      ].join('|');
      const id = fileIds.current.get(identity) ?? crypto.randomUUID();
      fileIds.current.set(identity, id);
      const report = (sent: number) =>
        setProgress(
          `Uploading… ${Math.floor(((before + sent) / total) * 100)}%`,
        );
      report(0);
      const result = await uploadPortalFile(
        file,
        id,
        {
          projectId,
          uploadedBy,
          changeRequestId: saved?.ok ? saved.id : undefined,
          note: String(data.get('note') ?? ''),
        },
        { onProgress: report },
      );
      if (!result.ok) failures.push(`${file.name}: ${result.message}`);
      before += file.size;
    }
    setProgress(null);
    router.refresh();

    const sent = files.length - failures.length;
    if (failures.length > 0) {
      return {
        ok: false,
        message: `${saved ? 'Your request is saved. ' : ''}${sent} of ${files.length} files uploaded. ${failures.join(' ')} Submit again to resend only what is missing.`,
      };
    }
    const count = `${sent} file${sent === 1 ? '' : 's'}`;
    return {
      ok: true,
      message: saved
        ? `${saved.message} ${count} attached.`
        : `${count} uploaded.`,
    };
  }

  return (
    <PortalForm {...form} action={submit} busyLabel={progress ?? busyLabel} />
  );
}
