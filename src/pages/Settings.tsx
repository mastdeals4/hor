import { useState } from 'react';
import { Building2, Warehouse, Layers, Users, Globe, Truck, ShieldCheck, KeyRound, ImageDown } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import CompanySettingsTab from './settings/CompanySettingsTab';
import CompaniesTab from './settings/CompaniesTab';
import GodownsTab from './settings/GodownsTab';
import UsersTab from './settings/UsersTab';
import WebsiteSettingsTab from './settings/WebsiteSettingsTab';
import ShippingSettingsTab from './settings/ShippingSettingsTab';
import BlogPermissionsTab from './settings/BlogPermissionsTab';
import AiProvidersTab from './settings/AiProvidersTab';
import ImageOptimizationTab from './settings/ImageOptimizationTab';

type SettingsTab = 'companies' | 'company' | 'godowns' | 'users' | 'website' | 'shipping' | 'blog-permissions' | 'ai-providers' | 'image-optimization';

export default function Settings() {
  const { isAdmin, canBlog } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTab>(
    isAdmin ? 'companies' : 'ai-providers'
  );

  const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    ...(isAdmin
      ? [
          { id: 'companies' as const, label: 'Billing Entities', icon: Layers },
          { id: 'users' as const, label: 'Users', icon: Users },
          { id: 'company' as const, label: 'Default Settings', icon: Building2 },
          { id: 'godowns' as const, label: 'Godowns', icon: Warehouse },
          { id: 'website' as const, label: 'Website', icon: Globe },
          { id: 'shipping' as const, label: 'Shipping', icon: Truck },
          { id: 'image-optimization' as const, label: 'Image Optimization', icon: ImageDown },
        ]
      : []),
    ...(isAdmin || canBlog('manage_permissions')
      ? [{ id: 'blog-permissions' as const, label: 'Blog Permissions', icon: ShieldCheck }]
      : []),
    { id: 'ai-providers' as const, label: 'AI Providers', icon: KeyRound },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-neutral-50">
      <div className="bg-white border-b border-neutral-100 px-5 py-3">
        <h1 className="text-sm font-bold text-neutral-900">Settings</h1>
        <p className="text-[11px] text-neutral-400 mt-0.5">Billing entities, users, company details, warehouses</p>
      </div>
      <div className="bg-white border-b border-neutral-200 px-5">
        <div className="flex gap-1">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors -mb-px ${
                  isActive ? 'border-primary-600 text-primary-700' : 'border-transparent text-neutral-500 hover:text-neutral-700'
                }`}>
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-primary-600' : 'text-neutral-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex-1">
        {isAdmin && activeTab === 'companies' && <CompaniesTab />}
        {isAdmin && activeTab === 'users' && <UsersTab />}
        {isAdmin && activeTab === 'company' && <CompanySettingsTab />}
        {isAdmin && activeTab === 'godowns' && <GodownsTab />}
        {isAdmin && activeTab === 'website' && <WebsiteSettingsTab />}
        {isAdmin && activeTab === 'shipping' && <ShippingSettingsTab />}
        {isAdmin && activeTab === 'image-optimization' && <ImageOptimizationTab />}
        {(isAdmin || canBlog('manage_permissions')) && activeTab === 'blog-permissions' && <BlogPermissionsTab />}
        {activeTab === 'ai-providers' && <AiProvidersTab />}
      </div>
    </div>
  );
}
