import React from 'react';
import { LayoutDashboard, Store, Receipt, Landmark, FileText, Settings, UserCircle, Shield, Upload, LogOut, Users } from 'lucide-react';
import { TABS, ROLES } from '../utils/constants';
import { hasPermission } from '../utils/helpers';

export const Sidebar = ({ activeTab, setActiveTab, currentUser, onLogout }: any) => {
  const menuItems = [
    { id: TABS.DASHBOARD, icon: LayoutDashboard, label: '總覽儀表板', minRole: ROLES.HELPER },
    { id: TABS.POS, icon: Store, label: '櫃台結帳', minRole: ROLES.HELPER },
    { id: TABS.EXPENSES, icon: Receipt, label: '費用管理中心', minRole: ROLES.STAFF },
    { id: TABS.BANK_IMPORT, icon: Upload, label: '銀行匯入', minRole: ROLES.STAFF },
    { id: TABS.BANK, icon: Landmark, label: '銀行與勾稽', minRole: ROLES.STAFF },
    { id: TABS.REPORTS, icon: FileText, label: '財務報表', minRole: ROLES.HELPER },
    { id: TABS.PAYROLL, icon: Users, label: '員工薪資', minRole: ROLES.STAFF },
  ];

  return (
    <div className="w-16 lg:w-64 bg-slate-950 text-white flex flex-col h-screen fixed left-0 top-0 z-30 transition-all duration-300 shadow-2xl border-r border-slate-800/80">
      {/* Brand Header */}
      <div className="p-3.5 flex items-center justify-center lg:justify-start lg:space-x-3 border-b border-slate-800/80 h-16 bg-slate-950/50 backdrop-blur-sm">
        <div className="w-9 h-9 bg-gradient-to-tr from-blue-600 to-cyan-500 rounded-xl flex items-center justify-center font-black text-white text-base tracking-tighter shrink-0 shadow-lg shadow-blue-500/20 ring-2 ring-white/10">
          iD
        </div>
        <div className="hidden lg:block overflow-hidden">
          <span className="font-black text-base tracking-wider text-white flex items-center">
            iDiving
            <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold bg-blue-500/20 text-blue-400 rounded border border-blue-500/30">PRO</span>
          </span>
          <p className="text-[10px] text-slate-500 font-medium tracking-tight">財務與行政管理系統</p>
        </div>
      </div>
      
      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-1.5">
        {menuItems.filter(item => hasPermission(currentUser.role, item.minRole)).map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full p-2.5 rounded-xl flex items-center justify-center lg:justify-start space-x-0 lg:space-x-3 transition-all duration-200 group relative ${
                isActive 
                  ? 'bg-blue-600 text-white font-semibold shadow-lg shadow-blue-600/30 ring-1 ring-blue-400/30' 
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/80'
              }`}
            >
              <item.icon size={20} className={`shrink-0 transition-transform group-hover:scale-105 ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-cyan-400'}`} />
              <span className="hidden lg:block text-sm tracking-wide">{item.label}</span>
              {isActive && (
                <span className="hidden lg:block ml-auto w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.8)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Admin Settings Link */}
      {hasPermission(currentUser.role, ROLES.ADMIN) && (
        <div className="px-2 pb-2">
          <button
            onClick={() => setActiveTab(TABS.ADMIN_PAGE)}
            className={`w-full p-2.5 rounded-xl flex items-center justify-center lg:justify-start space-x-0 lg:space-x-3 transition-all duration-200 border border-slate-800/80 ${
              activeTab === TABS.ADMIN_PAGE 
                ? 'bg-slate-800 text-white font-semibold shadow-md' 
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900'
            }`}
          >
            <Settings size={20} className="shrink-0 text-slate-400 group-hover:text-white" />
            <span className="hidden lg:block text-sm font-medium">系統權限管理</span>
          </button>
        </div>
      )}

      {/* User Footer Profile */}
      <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/40">
        <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900/80 border border-slate-800/60 shadow-inner">
          <div className="flex items-center space-x-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-slate-700 to-slate-600 flex items-center justify-center shrink-0 text-slate-200 ring-1 ring-white/10 font-bold text-xs uppercase">
              {currentUser.name ? currentUser.name.slice(0, 1) : <UserCircle size={18} />}
            </div>
            <div className="overflow-hidden hidden lg:block">
              <p className="text-xs font-bold truncate text-white leading-tight">{currentUser.name}</p>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <p className="text-[10px] text-slate-400 truncate font-medium">
                  {currentUser.role.label}
                </p>
              </div>
            </div>
          </div>
          <button 
            onClick={onLogout}
            className="text-slate-400 hover:text-red-400 hover:bg-red-500/10 p-1.5 rounded-lg transition-colors hidden lg:block"
            title="登出系統"
          >
            <LogOut size={16} />
          </button>
        </div>
        <button 
          onClick={onLogout}
          className="w-full mt-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 p-2 rounded-lg transition-colors flex justify-center lg:hidden"
          title="登出系統"
        >
          <LogOut size={18} />
        </button>
      </div>
    </div>
  );
};
