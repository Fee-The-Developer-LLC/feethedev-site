import {
  addClientService,
  updateClientService,
} from '@/app/dashboard/admin/actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import type { PortalClientRow, PortalClientServiceRow } from '@/lib/db/types';
import { assignableGroups } from '@/lib/portal/service-view';
import {
  MCP_SERVICES,
  SERVICE_LIMITS,
  SERVICE_STATUSES,
} from '@/lib/portal/services';

const optional = <span className="font-normal text-slate-400">(optional)</span>;

const statusLabel = (id: string) =>
  SERVICE_STATUSES.find((status) => status.id === id)?.label ?? id;

/** MCP rows are saved under one name; the studio needs to see which kind. */
const kindLabel = (service: PortalClientServiceRow) =>
  MCP_SERVICES.find((entry) => entry.key === service.service_key)?.label ??
  service.service_name;

/**
 * Fields shared by the add and edit forms. No maxLength on the link, features
 * or note: a browser would cut a long paste without saying so, while the
 * server refuses it with a reason.
 */
function ServiceFields({ service }: { service?: PortalClientServiceRow }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          Title {optional}
          <input
            name="title"
            defaultValue={service?.title ?? ''}
            maxLength={SERVICE_LIMITS.title}
            placeholder="Shown instead of the service name"
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          Status
          <select
            name="status"
            defaultValue={service?.status ?? 'setup'}
            className={fieldClass}
          >
            {SERVICE_STATUSES.map((status) => (
              <option key={status.id} value={status.id}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={labelClass}>
        Link {optional}
        <input
          name="link"
          type="url"
          defaultValue={service?.link_url ?? ''}
          placeholder="https://"
          className={fieldClass}
        />
        <span className="mt-1 block text-xs font-normal leading-5 text-slate-400">
          For an MCP server, use its address. It is required once Active. The
          client sees this link, so never paste keys or passwords.
        </span>
      </label>
      <label className={labelClass}>
        What it includes {optional}
        <textarea
          name="features"
          rows={4}
          defaultValue={service?.features ?? ''}
          placeholder="One per line"
          className={fieldClass}
        />
        <span className="mt-1 block text-xs font-normal leading-5 text-slate-400">
          Up to {SERVICE_LIMITS.features} lines. Leave blank to use the
          published list.
        </span>
      </label>
      <label className={labelClass}>
        Note to client {optional}
        <input
          name="note"
          defaultValue={service?.note ?? ''}
          className={fieldClass}
        />
      </label>
    </>
  );
}

/** Admin: add, edit and end the services shown on a client's dashboard. */
export function AdminServices({
  clients,
  services,
  className,
  eyebrowClassName,
}: {
  clients: PortalClientRow[];
  services: PortalClientServiceRow[] | null;
  className: string;
  eyebrowClassName: string;
}) {
  const withServices = clients.filter((client) =>
    services?.some((service) => service.client_id === client.id),
  );

  return (
    <section
      id="client-services"
      aria-labelledby="client-services-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Services</p>
      <h2
        id="client-services-heading"
        className="mt-2 text-2xl font-semibold text-white"
      >
        Client services
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        These show under &ldquo;Your services&rdquo; on the client&apos;s
        dashboard. The Fee The Developer MCP and their website are added
        automatically.
      </p>

      {!services ? (
        <p className="mt-4 text-sm text-coral">
          Client services could not be read. This needs database update 0006
          (0006_client_services.sql).
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Attach a client first.</p>
      ) : (
        <div className="mt-5 grid items-start gap-6 lg:grid-cols-2">
          <PortalForm
            action={addClientService}
            submitLabel="Add service"
            busyLabel="Adding…"
          >
            <label className={labelClass}>
              Client
              {/* No default: a service saved to the wrong client shows them
                  another company's details. */}
              <select
                name="clientId"
                required
                defaultValue=""
                className={fieldClass}
              >
                <option value="">Pick a client</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.display_name} ({client.email})
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Service
              <select
                name="serviceKey"
                required
                defaultValue=""
                className={fieldClass}
              >
                <option value="">Pick a service</option>
                {assignableGroups.map((group) => (
                  <optgroup key={group.name} label={group.name}>
                    {group.options.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <ServiceFields />
          </PortalForm>

          <div className="space-y-6">
            {withServices.length === 0 && (
              <p className="text-sm text-slate-400">No services added yet.</p>
            )}
            {withServices.map((client) => (
              <div key={client.id}>
                <h3 className="font-semibold text-white">
                  {client.display_name}
                  {client.company && (
                    <span className="font-normal text-slate-400">
                      {' '}
                      · {client.company}
                    </span>
                  )}
                </h3>
                <ul className="mt-3 space-y-3">
                  {services
                    .filter((service) => service.client_id === client.id)
                    .map((service) => (
                      <li key={service.id}>
                        <details className="rounded-2xl border border-white/10 bg-black/25 p-5">
                          <summary className="cursor-pointer">
                            <span className="font-semibold text-white">
                              {service.title ?? kindLabel(service)}
                            </span>{' '}
                            <span className="text-xs text-slate-400">
                              {service.title && `${kindLabel(service)} · `}
                              {statusLabel(service.status)}
                            </span>
                          </summary>
                          <PortalForm
                            action={updateClientService}
                            submitLabel="Save service"
                            busyLabel="Saving…"
                            resetOnSuccess={false}
                            compact
                            className="mt-4"
                          >
                            <input
                              type="hidden"
                              name="serviceId"
                              value={service.id}
                            />
                            <ServiceFields service={service} />
                            <p className="text-xs leading-5 text-slate-400">
                              Ended hides it from the client and keeps the
                              record.
                            </p>
                          </PortalForm>
                        </details>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
