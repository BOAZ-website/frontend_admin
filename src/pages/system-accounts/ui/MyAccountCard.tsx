import type {
  AdminAccount,
  MyAccount,
  PermissionCatalog,
} from '@/entities/admin-account/model/types';
import { trackLabelOf } from '@/entities/track/model/track';
import { TABLE_BOX } from '@/shared/ui/table/tableStyles';

import { PermissionChips } from './PermissionChips';

interface MyAccountCardProps {
  /** 읽지 못했으면 null. */
  catalog: PermissionCatalog | null;
  me: MyAccount;
  /** 본인 계정 상세(ADMIN-03). 읽지 못했으면 null이고 부문·기수·아이디는 '-'로 둔다. */
  detail: AdminAccount | null;
}

const UNKNOWN = '-';

/**
 * 운영진 계정 목록 조회 권한이 없는 계정이 보는 본인 정보. 이름·소속·권한은 /me, 부문·기수·역할·아이디는 상세(ADMIN-03)로 보인다.
 * 본인 비밀번호는 여기서 바꾸지 않고 화면 위 내 계정 창에서 바꾼다. 이름·기수·부문은 동아리원 관리에서 고친다.
 */
export function MyAccountCard({ catalog, me, detail }: MyAccountCardProps) {
  const items = [
    { label: '소속', value: me.team_name },
    { label: '부문', value: detail ? trackLabelOf(detail.track, detail.term) : UNKNOWN },
    { label: '기수', value: detail ? `${detail.term}기` : UNKNOWN },
  ];

  return (
    <section className={`${TABLE_BOX} max-w-2xl p-4`} aria-labelledby="my-account-name">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2
            id="my-account-name"
            className="flex items-baseline gap-2 text-base font-bold text-slate-900"
          >
            <span>{me.display_name}</span>
            {detail && <span className="text-xs font-normal text-slate-500">{detail.role}</span>}
          </h2>
          <p className="mt-1 font-mono text-xs text-slate-500">{detail?.username ?? UNKNOWN}</p>
        </div>

        <p className="text-xs text-slate-500">비밀번호는 화면 위 내 계정에서 바꿉니다.</p>
      </div>

      <dl className="grid grid-cols-3 gap-x-6 pt-4 text-xs">
        {items.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-xs font-semibold text-slate-500">{label}</dt>
            <dd className="mt-1 text-xs font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 border-t border-slate-100 pt-4">
        <p className="mb-2 text-xs font-semibold text-slate-500">권한</p>
        {catalog ? (
          <PermissionChips catalog={catalog} effectivePermissions={me.effective_permissions} />
        ) : (
          <span className="text-xs text-slate-500">권한 목록을 불러오지 못했습니다.</span>
        )}
      </div>
    </section>
  );
}
