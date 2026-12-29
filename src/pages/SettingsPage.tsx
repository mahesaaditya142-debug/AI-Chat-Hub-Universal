import { useEffect, useState } from 'react';
import { Check, Settings as SettingsIcon } from 'lucide-react';
import type { AuthUser, ResponseMode, UserSettings } from '../../shared/types';
import { MODEL_NOTIFICATIONS } from '../../shared/modelsCatalog';
import { SETTINGS_RESPONSE_MODE_HELPER } from '../../shared/personas';
import { ModelCombobox } from '../components/ModelCombobox';

interface SettingsPageProps {
  settings: UserSettings;
  user: AuthUser | null;
  onSave: (next: Partial<UserSettings>) => Promise<void>;
  onGoAuth: () => void;
}

export function SettingsPage({ settings, user, onSave, onGoAuth }: SettingsPageProps) {
  const [modelId, setModelId] = useState(settings.defaultModelId);
  const [responseMode, setResponseMode] = useState<ResponseMode>(settings.defaultResponseMode);
  const [instructions, setInstructions] = useState(settings.customInstructions);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setModelId(settings.defaultModelId);
    setResponseMode(settings.defaultResponseMode);
    setInstructions(settings.customInstructions);
  }, [settings]);

  const handleSave = async (patch: Partial<UserSettings>) => {
    await onSave(patch);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-8 md:px-10 space-y-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-950">
          <SettingsIcon className="h-6 w-6 text-violet-600" />
          <span>Settings</span>
        </h1>
        <p className="mt-1 text-sm text-slate-600">Configure your AI command center preferences.</p>
      </div>

      {/* Default Behavior matching model-matchup-chat-hub & model-meadow-chat */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div>
          <h2 className="text-base font-bold text-slate-950">Default Behavior</h2>
          <p className="mt-0.5 text-xs text-slate-500">Set defaults for new conversations.</p>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-900">Default Model</label>
          <ModelCombobox
            value={modelId}
            onChange={(val) => {
              setModelId(val);
              handleSave({ defaultModelId: val });
            }}
            label="Default Model"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="default-response-mode" className="block text-sm font-semibold text-slate-900">
            Default Response Mode
          </label>
          <select
            id="default-response-mode"
            value={responseMode}
            onChange={(e) => {
              const mode = e.target.value as ResponseMode;
              setResponseMode(mode);
              handleSave({ defaultResponseMode: mode });
            }}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          >
            <option value="fast">Fast</option>
            <option value="reasoning">Reasoning</option>
            <option value="thinking">Thinking</option>
          </select>
          <p className="text-xs leading-relaxed text-slate-500">{SETTINGS_RESPONSE_MODE_HELPER}</p>
        </div>

        <div className="space-y-2">
          <label htmlFor="custom-instructions" className="block text-sm font-semibold text-slate-900">
            Instruksi tambahan
          </label>
          <textarea
            id="custom-instructions"
            rows={4}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            onBlur={() => handleSave({ customInstructions: instructions })}
            placeholder="Mis. selalu jawab dengan contoh kode TypeScript"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
          <p className="text-xs text-slate-500">
            Ditambahkan di atas gaya persona setiap model, bukan menggantinya.
          </p>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() =>
              handleSave({
                defaultModelId: modelId,
                defaultResponseMode: responseMode,
                customInstructions: instructions,
              })
            }
            className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
          >
            Simpan Pengaturan
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              <span>Tersimpan</span>
            </span>
          )}
        </div>
      </section>

      {/* Dual-mode account status summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-950">Dual-Mode Account Structure</h2>
            <p className="mt-1 text-xs text-slate-600">
              {user
                ? `Masuk sebagai ${user.name} (${user.email}). Percakapan tersinkron ke akun Anda.`
                : 'Saat ini menggunakan Mode Perangkat (Tamu). Masuk untuk menyinkronkan riwayat ke akun.'}
            </p>
          </div>
          {!user && (
            <button
              type="button"
              onClick={onGoAuth}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
            >
              Log In / Daftar
            </button>
          )}
        </div>
      </section>

      {/* Recent model version updates */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-950">Catatan Pembaruan Versi Model</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Pengalihan otomatis saat versi lama dihentikan dan penambahan model terbaru ke katalog 2.875 model.
          </p>
        </div>
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {MODEL_NOTIFICATIONS.slice(0, 12).map((n) => (
            <div key={n.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">{n.title}</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {n.created_at.slice(0, 10)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
