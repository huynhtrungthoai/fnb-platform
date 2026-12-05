# shared-components (admin)

Component dùng lại **chỉ trong app admin**, ghép từ `@fnb/ui-web`. Không import thư viện UI gốc, không gọi API, không chứa nghiệp vụ. Quy tắc: `docs/ui-rules.md` mục 1, `plans/03-design-system.md` mục 7.2.

Khi `customer-web` cũng cần một component ở đây thì chuyển nó lên `packages/ui-web` trong cùng thay đổi.

| Component                                 | File                    | Việc                                                                                                                                                 | Props                                                                          |
| ----------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `SettingsBar`                             | `settings-bar.tsx`      | `LanguageSwitcher` và `ThemeSwitcher` đặt cạnh nhau, đọc ngôn ngữ và chế độ sáng/tối hiện tại của app                                                | `onLocaleChange(locale)`                                                       |
| `PermissionGate`                          | `permission-gate.tsx`   | Quyền của một màn hình (06 mục 7.2): vào thẳng URL không có quyền, hay mất quyền khi đang mở, thì hiện `NoPermission`                                | `permission`, `children`                                                       |
| `FormTextField`                           | `form-text-field.tsx`   | `Input` gắn với một ô của react-hook-form, lỗi dịch theo mã lỗi Zod                                                                                  | `control`, `name`, `customErrors?`, mọi props của `Input`                      |
| `PermissionMatrix`                        | `permission-matrix.tsx` | Bảng tick quyền của nhóm quyền (06 mục 9): theo module, tìm, lọc Nhạy cảm/Đang bật/Mới, tự tick quyền bắt buộc đi kèm, khoá quyền người sửa không có | `catalog`, `value`, `onChange`, `canChange(code)`, `isNew?(code)`, `readOnly?` |
| `CategoryColorDot`, `CategoryColorPicker` | `category-color.tsx`    | Màu nhóm món (TD1): chấm màu kèm tên; chọn trong 6 màu thương hiệu (token `category-*`) dạng radio, phím mũi tên đổi lựa chọn                        | `color` / `label`, `value`, `onChange`, `hint?`, `disabled?`                   |
| `Notice` | `notice.tsx` | Dòng thông báo trên bảng hay form (tồn thấp, đơn chưa trừ kho, gợi ý), màu theo token trạng thái, luôn kèm icon | `tone?: 'info' \| 'warning' \| 'danger'`, `icon?`, `action?`, `children` |
| `QuantityInput` | `quantity-input.tsx` | Ô nhập số lượng kho (đơn vị cơ sở hay đơn vị mua, tối đa ba chữ số thập phân, nhận dấu phẩy hay dấu chấm), đơn vị hiện sau số | `value: number \| null`, `onChange`, `unit?`, `allowNegative?`, props của `Input` |
| `Trend` | `trend.tsx` | Dòng so sánh dưới con số (tăng/giảm so với tuần trước, kỳ trước): mũi tên và màu theo chiều, `isRiseBad` cho giảm giá, huỷ; kèm `percentChange()` | `change: number \| null`, `children`, `isRiseBad?` |
| `StockStatusBadge` | `stock-status-badge.tsx` | Trạng thái tồn so với mức tối thiểu (INV-44): Đủ hàng, Tồn thấp, Hết hàng, Tồn âm, Ngừng dùng | `status` |
