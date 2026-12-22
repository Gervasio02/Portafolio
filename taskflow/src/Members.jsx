import { useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { Avatar, ConfirmButton, Modal, displayMoment, roles } from "./ui.jsx";

const permissions = {
  OWNER: "Administra el tablero y a sus personas",
  EDITOR: "Crea, cambia y mueve tarjetas",
  VIEWER: "Solo consulta",
};

export function Members({
  board,
  user,
  api,
  close,
  invite,
  changeRole,
  remove,
  leave,
  busy,
  error,
}) {
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState("");
  const [pending, setPending] = useState([]);
  const [removing, setRemoving] = useState("");
  const [localError, setLocalError] = useState("");
  const owner = board.role === "OWNER";

  async function loadPending() {
    if (!owner) return;
    try {
      setPending(await api.request(`/boards/${board.id}/invitations`));
      setLocalError("");
    } catch (failure) {
      setLocalError(failure.message);
    }
  }
  useEffect(() => {
    void loadPending();
  }, [board.id, owner]);

  return (
    <Modal
      title="Personas del tablero"
      close={close}
      error={error || localError}
    >
      <ul className="members">
        {board.members.map((member) => (
          <li key={member.id}>
            <Avatar name={member.name} />
            <div className="member-name">
              <strong>
                {member.name}
                {member.id === user.id ? " (tú)" : ""}
              </strong>
              <span>{permissions[member.role]}</span>
            </div>
            {removing === member.id ? (
              <div
                className="member-confirm"
                role="group"
                aria-label={`Quitar a ${member.name}`}
              >
                <button
                  type="button"
                  className="button danger"
                  disabled={busy}
                  autoFocus
                  onClick={async () => {
                    await remove(member.id);
                    setRemoving("");
                  }}
                >
                  Quitar
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setRemoving("")}
                >
                  Cancelar
                </button>
              </div>
            ) : owner && member.role !== "OWNER" ? (
              <>
                <select
                  aria-label={`Rol de ${member.name}`}
                  value={member.role}
                  disabled={busy}
                  onChange={(event) =>
                    changeRole(member.id, event.target.value)
                  }
                >
                  <option value="EDITOR">Editor</option>
                  <option value="VIEWER">Lector</option>
                </select>
                <button
                  type="button"
                  className="icon"
                  disabled={busy}
                  aria-label={`Quitar a ${member.name}`}
                  onClick={() => setRemoving(member.id)}
                >
                  <X size={17} />
                </button>
              </>
            ) : (
              <span className="role-name">{roles[member.role]}</span>
            )}
          </li>
        ))}
      </ul>
      {owner && user.demo && (
        <p className="hint">
          Las invitaciones se activan al crear una cuenta. En la demostración
          puedes cambiar los roles de este equipo ficticio.
        </p>
      )}
      {owner && !user.demo && (
        <form
          className="invite"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const result = await invite(Object.fromEntries(new FormData(form)));
            if (result) {
              setLink({
                email: result.email,
                url: `${window.location.origin}/#invitation=${result.token}`,
              });
              setCopied("");
              form.reset();
              await loadPending();
            }
          }}
        >
          <h3>Invitar a alguien</h3>
          <div className="form-grid">
            <label>
              Correo electrónico
              <input
                name="email"
                type="email"
                placeholder="nombre@empresa.cl"
                required
              />
            </label>
            <label>
              Rol
              <select name="role">
                <option value="EDITOR">Editor: crea y mueve tarjetas</option>
                <option value="VIEWER">Lector: solo consulta</option>
              </select>
            </label>
          </div>
          <button className="button primary" disabled={busy}>
            <UserPlus size={16} /> Crear enlace de invitación
          </button>
          {link && (
            <div className="invite-link" role="status">
              <label>
                Envía este enlace a {link.email}. TaskFlow no manda correos y no
                volverá a mostrarlo.
                <input
                  value={link.url}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
              </label>
              <button
                className="button secondary"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link.url);
                    setCopied("Enlace copiado");
                  } catch {
                    setCopied("Selecciona el enlace y cópialo a mano");
                  }
                }}
              >
                {copied || "Copiar enlace"}
              </button>
            </div>
          )}
        </form>
      )}
      {owner && pending.length > 0 && (
        <section>
          <h3>Invitaciones sin usar</h3>
          <ul className="members">
            {pending.map((item) => (
              <li key={item.id}>
                <div className="member-name">
                  <strong>{item.email}</strong>
                  <span>
                    {roles[item.role]}, vence el {displayMoment(item.expiresAt)}
                  </span>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  aria-label={`Anular la invitación de ${item.email}`}
                  onClick={async () => {
                    try {
                      await api.request(
                        `/boards/${board.id}/invitations/${item.id}`,
                        { method: "DELETE" },
                      );
                      if (link?.email === item.email) setLink(null);
                    } catch (failure) {
                      setLocalError(failure.message);
                    }
                    await loadPending();
                  }}
                >
                  Anular
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!owner && !user.demo && (
        <div className="modal-actions">
          <ConfirmButton
            label="Salir del tablero"
            question="Dejarás de ver este tablero y tus tarjetas quedarán sin responsable. Para volver necesitarás otra invitación."
            confirm="Salir"
            action={leave}
            disabled={busy}
          />
        </div>
      )}
    </Modal>
  );
}
