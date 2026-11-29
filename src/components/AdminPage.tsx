import React, { useState, useRef } from 'react';
import { Shield, Plus, UserPlus, Trash2, Info, FileText, X } from 'lucide-react';
import { ROLES } from '../utils/constants';
import { hasPermission, formatCurrency } from '../utils/helpers';

const RoleInfoTooltip = () => {
  const [show, setShow] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  const handleMouseEnter = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({ top: rect.top, left: rect.left + rect.width / 2 });
      setShow(true);
    }
  };

  return (
    <div className="inline-flex items-center ml-1" ref={triggerRef} onMouseEnter={handleMouseEnter} onMouseLeave={() => setShow(false)}>
      <Info size={14} className="text-slate-400 cursor-help hover:text-blue-500 transition-colors" />
      {show && (
        <div 
          style={{ position: 'fixed', top: position.top - 10, left: position.left, transform: 'translate(-50%, -100%)' }} 
          className="w-64 p-3 bg-slate-800 text-white text-xs rounded-lg shadow-xl z-[100] text-left"
        >
          <div className="font-bold mb-2 text-slate-200 border-b border-slate-600 pb-1">權限角色說明</div>
          <ul className="space-y-1.5">
            {Object.values(ROLES).filter(r => r.id !== 'creator').map(r => (
              <li key={r.id}>
                <span className="font-bold text-blue-300">{r.label}：</span>
                <span className="text-slate-300">{(r as any).description}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export const AdminPage = ({ users, transactions = [], onUpdateRole, onDeleteUser, onAddUser, currentUser }: any) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: ROLES.STAFF.id });
  const [userToDelete, setUserToDelete] = useState<any>(null);
  const [selectedUserForTransactions, setSelectedUserForTransactions] = useState<any>(null);

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newUser.name.trim();
    const normalizedEmail = newUser.email.trim().toLowerCase();
    if (trimmedName && normalizedEmail) {
      const role = Object.values(ROLES).find(r => r.id === newUser.role) || ROLES.STAFF;
      onAddUser({
        id: `u${Date.now()}`,
        name: trimmedName,
        email: normalizedEmail,
        role: role
      });
      setNewUser({ name: '', email: '', role: ROLES.STAFF.id });
      setShowAddForm(false);
    }
  };

  const canManageUsers = hasPermission(currentUser.role, ROLES.ADMIN);

  if (!canManageUsers) {
    return (
      <div className="h-full bg-slate-50 p-4 md:p-8 flex items-center justify-center">
        <div className="text-center text-slate-500">您沒有權限存取此頁面。</div>
      </div>
    );
  }

  return (
    <div className="h-full bg-slate-50 p-4 md:p-8 overflow-y-auto">
       <div className="max-w-4xl mx-auto bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center">
             <div>
               <h2 className="text-xl font-bold text-slate-800 flex items-center">
                 <Shield className="mr-2 text-blue-600"/> 系統權限管理
               </h2>
               <p className="text-sm text-slate-500 mt-1">管理員可在此分配 Google 帳號的系統操作權限。</p>
             </div>
             <button 
               onClick={() => setShowAddForm(!showAddForm)}
               className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold shadow-sm transition-all flex items-center text-sm"
             >
               {showAddForm ? '取消新增' : <><UserPlus size={16} className="mr-2" /> 新增使用者</>}
             </button>
          </div>

          {showAddForm && (
            <div className="p-6 border-b border-slate-100 bg-slate-50">
              <form onSubmit={handleAddUser} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">使用者名稱</label>
                  <input 
                    type="text" 
                    required
                    placeholder="例如：王小明"
                    className="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    value={newUser.name}
                    onChange={(e) => setNewUser({...newUser, name: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">電子郵件 (登入帳號)</label>
                  <input 
                    type="email" 
                    required
                    placeholder="email@example.com"
                    className="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    value={newUser.email}
                    onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                  />
                </div>
                <div>
                  <label className="flex items-center text-xs font-bold text-slate-500 mb-1">
                    權限角色
                    <RoleInfoTooltip />
                  </label>
                  <select 
                    className="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    value={newUser.role}
                    onChange={(e) => setNewUser({...newUser, role: e.target.value})}
                  >
                    {Object.values(ROLES).filter(r => r.id !== 'creator').map(r => (
                      <option key={r.id} value={r.id} title={(r as any).description}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <button type="submit" className="w-full bg-emerald-500 hover:bg-emerald-600 text-white p-2 rounded-lg font-bold shadow-sm transition-all flex items-center justify-center text-sm h-[38px]">
                    <Plus size={16} className="mr-1" /> 確認新增
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="overflow-x-auto">
             <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500 font-medium">
                   <tr>
                      <th className="p-4">使用者名稱 / Google 帳號</th>
                      <th className="p-4">
                        <div className="flex items-center">
                          當前權限角色
                          <RoleInfoTooltip />
                        </div>
                      </th>
                      <th className="p-4 text-right">操作</th>
                   </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                   {users.filter((u: any) => u.role.id !== 'creator').map((u: any) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                         <td className="p-4">
                            <div className="font-bold text-slate-700">{u.name}</div>
                            <div className="text-xs text-slate-400">{u.email}</div>
                         </td>
                         <td className="p-4">
                            <span className={`px-2 py-1 rounded-full text-xs font-bold 
                               ${u.role.id === 'creator' ? 'bg-purple-100 text-purple-700' :
                                 u.role.id === 'admin' ? 'bg-red-100 text-red-700' :
                                 u.role.id === 'manager' ? 'bg-orange-100 text-orange-700' :
                                 u.role.id === 'store_manager' ? 'bg-blue-100 text-blue-700' :
                                 u.role.id === 'staff' ? 'bg-green-100 text-green-700' :
                                 'bg-slate-100 text-slate-600'
                               }`}>
                               {u.role.label}
                            </span>
                         </td>
                         <td className="p-4 text-right flex items-center justify-end space-x-2">
                            <button
                               onClick={() => setSelectedUserForTransactions(u)}
                               className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-50 rounded transition-colors"
                               title="查看交易明細"
                            >
                               <FileText size={14} />
                            </button>
                            <select 
                               className="bg-white border border-slate-300 rounded px-2 py-1 text-xs outline-none"
                               value={u.role.id}
                               onChange={(e) => {
                                  const newRole = Object.values(ROLES).find(r => r.id === e.target.value);
                                  onUpdateRole(u.id, newRole);
                               }}
                            >
                               {Object.values(ROLES).filter(r => r.id !== 'creator').map(r => (
                                  <option key={r.id} value={r.id} title={(r as any).description}>{r.label}</option>
                               ))}
                            </select>
                            <button 
                               onClick={() => setUserToDelete(u)}
                               className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                               title="刪除使用者"
                            >
                               <Trash2 size={14} />
                            </button>
                         </td>
                      </tr>
                   ))}
                </tbody>
             </table>
          </div>
       </div>

       {/* Custom Delete Confirmation Modal */}
       {userToDelete && (
         <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
           <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden animate-in fade-in zoom-in duration-200">
             <div className="p-6 text-center">
               <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                 <Trash2 size={32} />
               </div>
               <h3 className="text-xl font-bold text-slate-800 mb-2">確認刪除？</h3>
               <p className="text-slate-500 text-sm">
                 您確定要刪除使用者 <span className="font-bold text-slate-700">「{userToDelete.name}」</span> 嗎？<br/>
                 此操作將立即移除其系統存取權限，且無法復原。
               </p>
             </div>
             <div className="flex border-t border-slate-100">
               <button 
                 onClick={() => setUserToDelete(null)}
                 className="flex-1 p-4 text-slate-500 font-bold hover:bg-slate-50 transition-colors border-r border-slate-100"
               >
                 取消
               </button>
               <button 
                 onClick={() => {
                   onDeleteUser(userToDelete.id);
                   setUserToDelete(null);
                 }}
                 className="flex-1 p-4 text-red-600 font-bold hover:bg-red-50 transition-colors"
               >
                 確認刪除
               </button>
             </div>
           </div>
         </div>
       )}

       {/* User Transactions Modal */}
       {selectedUserForTransactions && (
         <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
           <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[80vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
             <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
               <div>
                 <h3 className="text-lg font-bold text-slate-800 flex items-center">
                   <FileText className="mr-2 text-blue-600" size={20} />
                   {selectedUserForTransactions.name} 的交易明細
                 </h3>
                 <p className="text-xs text-slate-500 mt-1">顯示該使用者建立的所有交易紀錄</p>
               </div>
               <button 
                 onClick={() => setSelectedUserForTransactions(null)}
                 className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-full transition-colors"
               >
                 <X size={20} />
               </button>
             </div>
             <div className="p-0 overflow-y-auto flex-1">
               <table className="w-full text-left text-sm">
                 <thead className="bg-slate-50 text-slate-500 font-medium sticky top-0 shadow-sm">
                   <tr>
                     <th className="p-4">日期</th>
                     <th className="p-4">類型</th>
                     <th className="p-4">分類</th>
                     <th className="p-4">項目/描述</th>
                     <th className="p-4 text-right">金額</th>
                   </tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {transactions
                     .filter((t: any) => t.createdBy === selectedUserForTransactions.name)
                     .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
                     .map((t: any) => (
                     <tr key={t.id} className="hover:bg-slate-50">
                       <td className="p-4 text-slate-600">
                         {new Date(t.date).toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' })}
                       </td>
                       <td className="p-4">
                         <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                           t.type === 'income' && t.amount >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                         }`}>
                           {t.type === 'income' ? (t.amount < 0 ? '退款' : '收入') : '支出'}
                         </span>
                       </td>
                       <td className="p-4 text-slate-600">{t.category}</td>
                       <td className="p-4 text-slate-800 font-medium">
                         {t.item || t.description || '-'}
                       </td>
                       <td className={`p-4 text-right font-bold ${
                         t.type === 'income' && t.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                       }`}>
                         {t.type === 'income' && t.amount > 0 ? '+' : ''}{formatCurrency(t.type === 'expense' ? -t.amount : t.amount)}
                       </td>
                     </tr>
                   ))}
                   {transactions.filter((t: any) => t.createdBy === selectedUserForTransactions.name).length === 0 && (
                     <tr>
                       <td colSpan={5} className="p-8 text-center text-slate-500">
                         該使用者尚無任何交易紀錄
                       </td>
                     </tr>
                   )}
                 </tbody>
               </table>
             </div>
           </div>
         </div>
       )}
    </div>
  );
};
