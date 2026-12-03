import { useState, type FormEvent } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { adminCatalogApi } from "./api";
import { todayInTepic } from "./tepicTime";

export default function AdminCadidoPanel() {
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 2_000_000)
        throw new Error("Selecciona un Excel .xlsx de hasta 2 MB.");
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error("No se pudo leer el Excel."));
        reader.readAsDataURL(file);
      });
      const result = await adminCatalogApi.importSeries(Number(fields.get("year")), data, {
        name: String(fields.get("name") ?? ""), reference: String(fields.get("reference") ?? ""),
      });
      setMessage(`Edición registrada con ${result.created} series. Autoriza sus códigos desde Asignar CADIDO en el catálogo de áreas.`);
      form.reset();
      setFile(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo importar el CADIDO.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="surface form-surface admin-cadido-import">
    <header className="surface-heading">
      <div className="heading-icon"><FileSpreadsheet size={22} aria-hidden="true" /></div>
      <div><h2>Nuevo CADIDO</h2><p>Importa las series, sus vigencias en Trámite y Concentración y sus valores documentales.</p></div>
    </header>
    {error && <p className="inline-notice" role="alert">{error}</p>}
    {message && <p className="success-banner" role="status">{message}</p>}
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="form-field"><span>Año de la edición</span><input name="year" type="number" min={1900} max={2200} defaultValue={todayInTepic().slice(0, 4)} required /></label>
        <label className="form-field"><span>Nombre</span><input name="name" maxLength={220} required /></label>
        <label className="form-field"><span>Referencia documental</span><input name="reference" maxLength={350} /></label>
      </div>
      <label className="form-field admin-cadido-file">
        <span><FileSpreadsheet size={17} aria-hidden="true" /> Archivo de la edición (.xlsx)</span>
        <input type="file" accept=".xlsx" required disabled={saving} onChange={event=>setFile(event.target.files?.[0])} />
      </label>
      <p className="catalog-note">En la plantilla, separa con comas los valores aplicables a cada serie: Administrativo, Legal, Fiscal, Contable y Técnico.</p>
      <div className="form-actions">
        <button className="button button--secondary" type="button" onClick={()=>void adminCatalogApi.downloadTemplate().catch(cause=>setError(cause.message))}><Download size={16}/> Descargar plantilla</button>
        <button className="button button--primary" disabled={!file||saving}><Upload size={16}/>{saving?"Importando…":"Crear edición e importar"}</button>
      </div>
    </form>
  </section>;
}
