import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { workspacePreferencesApi, type WorkspacePreferences as Preferences } from "./api";
import { Moon, Settings, Sun, X } from "lucide-react";

const backgrounds = {
  institutional: ["Institucional", "Institutional"],
  white: ["Blanco", "White"],
  gray: ["Gris claro", "Light gray"],
  slate: ["Gris oscuro", "Dark gray"],
  black: ["Negro", "Black"],
  blue: ["Azul pastel", "Pastel blue"],
} as const;
type Background = keyof typeof backgrounds;
const defaults: Preferences = {
  language: "es", background: "institutional", textSize: 100, brightness: 100, softLight: false, reduceMotion: false,
};
const preferencesContext = createContext(defaults);
export const useWorkspacePreferences = () => useContext(preferencesContext);
export function useInterfaceText() {
  const {language} = useWorkspacePreferences();
  return (spanish: string, english: string) => language === "en" ? english : spanish;
}

function readLegacyPreferences(key: string): Preferences | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return null;
    return {
      language: saved.language === "en" ? "en" : "es",
      background: Object.prototype.hasOwnProperty.call(backgrounds, saved.background) ? saved.background : defaults.background,
      textSize: saved.textSize === 112 || saved.textSize === 125 ? saved.textSize : 100,
      brightness: Number.isInteger(saved.brightness) && saved.brightness >= 30 && saved.brightness <= 100 ? saved.brightness : 100,
      softLight: saved.softLight === true,
      reduceMotion: saved.reduceMotion === true,
    };
  } catch {
    return null;
  }
}

export function WorkspacePreferencesProvider({userId,children}:{
  userId: string;
  children: (openSettings: () => void) => ReactNode;
}) {
  const key = "semarnat.workspace-preferences." + userId;
  const [preferences,setPreferences] = useState(defaults);
  const [previewBrightness,setPreviewBrightness] = useState<number|null>(null);
  useEffect(()=>{
    const root=document.documentElement;
    const value=previewBrightness ?? preferences.brightness ?? 100;
    root.style.setProperty('--workspace-brightness',String(value/100));
    return ()=>root.style.removeProperty('--workspace-brightness');
  },[previewBrightness,preferences.brightness]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadError,setLoadError] = useState(false);
  const [retry,setRetry] = useState(0);
  const [open,setOpen] = useState(false);
  const [saveError,setSaveError] = useState(false);
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = preferences.language === "es" ? "es-MX" : "en";
    return () => { document.documentElement.lang = previous; };
  },[preferences.language]);

  useEffect(() => {
    document.body.dataset.workPalette = preferences.background;
    document.body.dataset.workSoftLight = String(preferences.softLight);
    return () => {
      delete document.body.dataset.workPalette;
      delete document.body.dataset.workSoftLight;
    };
  },[preferences.background,preferences.softLight]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const stored = await workspacePreferencesApi.get();
        const previous = stored ? null : readLegacyPreferences(key);
        if (!active) return;
        const current = stored ?? (previous ? await workspacePreferencesApi.save(previous,true) : defaults);
        if (!active) return;
        setPreferences(current);
        setLoadError(false);
        try { localStorage.removeItem(key); } catch {}
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  },[key,retry]);

  async function change(next: Preferences) {
    if (loading || loadError || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      setPreferences(await workspacePreferencesApi.save(next));
    } catch {
      setSaveError(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
      setPreviewBrightness(null);
    }
  }

  return <preferencesContext.Provider value={preferences}>
    {children(() => setOpen(true))}
    {open && <SettingsDialog preferences={preferences} change={change} close={() => {setPreviewBrightness(null);setOpen(false);}} previewBrightness={previewBrightness} setPreviewBrightness={setPreviewBrightness} saveError={saveError} loading={loading} saving={saving} loadError={loadError}
      retry={() => { setLoading(true);setLoadError(false);setRetry(value=>value+1); }} />}
  </preferencesContext.Provider>;
}

function SettingsDialog({preferences,change,close,saveError,loading,saving,loadError,retry,previewBrightness,setPreviewBrightness}:{
  preferences: Preferences;
  change: (next: Preferences) => void;
  close: () => void;
  saveError: boolean;
  loading: boolean;
  saving: boolean;
  loadError: boolean;
  retry: () => void;
  previewBrightness: number|null;
  setPreviewBrightness: (value:number|null)=>void;
}) {
  const t = useInterfaceText();
  const dialog = useRef<HTMLDialogElement>(null);
  const brightness=previewBrightness ?? preferences.brightness ?? 100;
  const commitBrightness=()=>{if(previewBrightness!==null && brightness!==(preferences.brightness??100))change({...preferences,brightness});else setPreviewBrightness(null);};
  useEffect(() => { dialog.current?.showModal(); },[]);
  return <dialog ref={dialog} className="workspace-preferences-dialog" aria-labelledby="workspace-preferences-title"
    onClose={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="workspace-preferences-dialog__body">
      <header>
        <Settings size={23} aria-hidden="true" />
        <h2 id="workspace-preferences-title">{t("Configuración","Settings")}</h2>
        <button className="icon-button" type="button" aria-label={t("Cerrar configuración","Close settings")} onClick={close}><X size={21} /></button>
      </header>
      {loadError && <div className="workspace-preferences-dialog__fields">
        <p role="alert">{t("No se pudieron cargar las preferencias de tu cuenta.","Your account preferences could not be loaded.")}</p>
        <button type="button" className="button button--secondary" onClick={retry}>{t("Reintentar","Try again")}</button>
      </div>}
      <fieldset className="workspace-preferences-dialog__fields" disabled={loading||saving||loadError}>
        <label className="form-field"><span>{t("Idioma de la aplicación","Application language")}</span>
          <select autoFocus value={preferences.language} onChange={event => change({...preferences,language:event.target.value as Preferences["language"]})}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </select>
        </label>
        {preferences.language === "en" && <p className="workspace-preferences-help" lang="en">
          Continue entering institutional records in Spanish. Official downloads retain their original language.
        </p>}
        <fieldset>
          <legend>{t("Fondo del espacio de trabajo","Workspace background")}</legend>
          <div className="workspace-preferences-dialog__modes">
            <button type="button" className="button button--secondary"
              aria-pressed={preferences.background === "institutional" || preferences.background === "white"}
              onClick={() => change({...preferences,background:"institutional"})}>
              <Sun size={18} /> {t("Claro","Light")}
            </button>
            <button type="button" className="button button--secondary"
              aria-pressed={preferences.background === "slate" || preferences.background === "black"}
              onClick={() => change({...preferences,background:"slate"})}>
              <Moon size={18} /> {t("Oscuro","Dark")}
            </button>
          </div>
          <div className="workspace-preferences-swatches">
            {(Object.keys(backgrounds) as Background[]).map(background => <button type="button" key={background}
              className="workspace-preferences-swatch" aria-pressed={preferences.background === background}
              onClick={() => change({...preferences,background})}>
              <span data-swatch={background} aria-hidden="true" />
              {t(backgrounds[background][0], backgrounds[background][1])}
            </button>)}
          </div>
        </fieldset>
        <label className="form-field"><span>{t("Tamaño de lectura","Reading size")}</span>
          <select value={preferences.textSize} onChange={event => change({...preferences,textSize:Number(event.target.value) as Preferences["textSize"]})}>
            <option value={100}>{t("Estándar","Standard")} · 100%</option>
            <option value={112}>{t("Grande","Large")} · 112%</option>
            <option value={125}>{t("Muy grande","Extra large")} · 125%</option>
          </select>
        </label>
        <div className="workspace-brightness-control">
          <label htmlFor="workspace-brightness"><span>{t("Brillo del espacio de trabajo","Workspace brightness")}</span><output htmlFor="workspace-brightness">{brightness}%</output></label>
          <div className="workspace-brightness-slider"><Sun size={15} aria-hidden="true"/><input id="workspace-brightness" type="range" min={30} max={100} step={1} value={brightness}
            onChange={event=>setPreviewBrightness(Number(event.target.value))}
            onPointerUp={commitBrightness} onPointerCancel={commitBrightness} onKeyUp={commitBrightness} onBlur={commitBrightness}/><Sun size={21} aria-hidden="true"/></div>
          <small>{t("Ajusta la luminosidad del sistema, no la del monitor.","Adjusts application brightness, not monitor brightness.")}</small>
        </div>
        <label className="workspace-preferences-toggle"><input type="checkbox" checked={preferences.softLight}
          onChange={event => change({...preferences,softLight:event.target.checked})} />
          {t("Luz suave en los paneles","Soften panel brightness")}
        </label>
        <label className="workspace-preferences-toggle"><input type="checkbox" checked={preferences.reduceMotion}
          onChange={event => change({...preferences,reduceMotion:event.target.checked})} />
          {t("Reducir animaciones","Reduce motion")}
        </label>
        {saveError && <p role="alert">{t("El sistema no pudo guardar el cambio en tu cuenta.","The system could not save the change to your account.")}</p>}
      </fieldset>
      <footer>
        {(loading||saving)&&<span role="status">{loading?t("Cargando…","Loading…"):t("Guardando…","Saving…")}</span>}

        <button type="button" className="button button--secondary" disabled={loading||saving||loadError} onClick={() => change(defaults)}>{t("Restablecer","Reset")}</button>
        <button type="button" className="button button--primary" onClick={close}>{t("Listo","Done")}</button>
      </footer>
    </div>
  </dialog>;
}
