import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Moon, Settings, Sun, X } from "lucide-react";

type Language = "es" | "en";
const backgrounds = {
  institutional: ["Institucional", "Institutional"],
  white: ["Blanco", "White"],
  gray: ["Gris claro", "Light gray"],
  slate: ["Gris oscuro", "Dark gray"],
  black: ["Negro", "Black"],
  blue: ["Azul pastel", "Pastel blue"],
} as const;
type Background = keyof typeof backgrounds;
type Preferences = {
  language: Language;
  background: Background;
  textSize: 100 | 112 | 125;
  softLight: boolean;
  reduceMotion: boolean;
};
const defaults: Preferences = {
  language: "es", background: "institutional", textSize: 100, softLight: false, reduceMotion: false,
};
const preferencesContext = createContext(defaults);
export const useWorkspacePreferences = () => useContext(preferencesContext);
export function useInterfaceText() {
  const {language} = useWorkspacePreferences();
  return (spanish: string, english: string) => language === "en" ? english : spanish;
}

function readPreferences(key: string): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return defaults;
    return {
      language: saved.language === "en" ? "en" : "es",
      background: Object.prototype.hasOwnProperty.call(backgrounds, saved.background) ? saved.background : defaults.background,
      textSize: saved.textSize === 112 || saved.textSize === 125 ? saved.textSize : 100,
      softLight: saved.softLight === true,
      reduceMotion: saved.reduceMotion === true,
    };
  } catch {
    return defaults;
  }
}

export function WorkspacePreferencesProvider({userId,children}:{
  userId: string;
  children: (openSettings: () => void) => ReactNode;
}) {
  const key = "semarnat.workspace-preferences." + userId;
  const [preferences,setPreferences] = useState(() => readPreferences(key));
  const [open,setOpen] = useState(false);
  const [saveError,setSaveError] = useState(false);
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = preferences.language === "es" ? "es-MX" : "en";
    return () => { document.documentElement.lang = previous; };
  },[preferences.language]);

  function change(next: Preferences) {
    setPreferences(next);
    try {
      localStorage.setItem(key,JSON.stringify(next));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }

  return <preferencesContext.Provider value={preferences}>
    {children(() => setOpen(true))}
    {open && <SettingsDialog preferences={preferences} change={change} close={() => setOpen(false)} saveError={saveError} />}
  </preferencesContext.Provider>;
}

function SettingsDialog({preferences,change,close,saveError}:{
  preferences: Preferences;
  change: (next: Preferences) => void;
  close: () => void;
  saveError: boolean;
}) {
  const t = useInterfaceText();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); },[]);
  return <dialog ref={dialog} className="workspace-preferences-dialog" aria-labelledby="workspace-preferences-title"
    onClose={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="workspace-preferences-dialog__body">
      <header>
        <Settings size={23} aria-hidden="true" />
        <h2 id="workspace-preferences-title">{t("Configuración","Settings")}</h2>
        <button className="icon-button" type="button" aria-label={t("Cerrar configuración","Close settings")} onClick={close}><X size={21} /></button>
      </header>
      <div className="workspace-preferences-dialog__fields">
        <label className="form-field"><span>{t("Idioma de la aplicación","Application language")}</span>
          <select autoFocus value={preferences.language} onChange={event => change({...preferences,language:event.target.value as Language})}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </select>
        </label>
        {preferences.language === "en" && <p className="workspace-preferences-help" lang="en">
          Navigation, settings and selected screens are available in English. Other screens and institutional documents may still appear in Spanish.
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
        <label className="workspace-preferences-toggle"><input type="checkbox" checked={preferences.softLight}
          onChange={event => change({...preferences,softLight:event.target.checked})} />
          {t("Luz suave en los paneles","Soften panel brightness")}
        </label>
        <label className="workspace-preferences-toggle"><input type="checkbox" checked={preferences.reduceMotion}
          onChange={event => change({...preferences,reduceMotion:event.target.checked})} />
          {t("Reducir animaciones","Reduce motion")}
        </label>
        {saveError && <p role="alert">{t("El navegador no pudo guardar tus preferencias.","The browser could not save your preferences.")}</p>}
      </div>
      <footer>
        <button type="button" className="button button--secondary" onClick={() => change(defaults)}>{t("Restablecer","Reset")}</button>
        <button type="button" className="button button--primary" onClick={close}>{t("Listo","Done")}</button>
      </footer>
    </div>
  </dialog>;
}
