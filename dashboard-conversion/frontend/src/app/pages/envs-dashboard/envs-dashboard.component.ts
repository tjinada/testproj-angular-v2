import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { interval, Subscription } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { DashboardEnvironments, EnvironmentConfig } from '../../models';
import { LaunchDarklyFlag, LaunchDarklyFlagsResult } from '../../models/environment.models';

@Component({
  selector: 'app-envs-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './envs-dashboard.component.html',
  styleUrls: ['./envs-dashboard.component.scss']
})
export class EnvsDashboardComponent implements OnInit, OnDestroy {
  dashboardData: DashboardEnvironments | null = null;
  lastUpdated: string = '';
  isLoading: boolean = true;
  error: string | null = null;
  searchQuery: string = '';
  private refreshSubscription?: Subscription;

  // Required fields
  requiredFields: string[] = ['envName', 'isam_env', 'url'];

  // Fields overridden in backend and should be allowed to be empty in the update payload (to allow clearing values)
  overriddenFields: string[] = ['sit_env', 'env_allocation'];

  // Collapse state
  collapsedEnvironments: Set<string> = new Set();

  toggleCollapse(envName: string): void {
    if (this.collapsedEnvironments.has(envName)) {
      this.collapsedEnvironments.delete(envName);
    } else {
      this.collapsedEnvironments.add(envName);
    }
  }

  isCollapsed(envName: string): boolean {
    return this.collapsedEnvironments.has(envName);
  }

  collapseAll(): void {
    this.sortedEnvironments.forEach(envName => this.collapsedEnvironments.add(envName));
  }

  expandAll(): void {
    this.collapsedEnvironments.clear();
  }

  get areAllVisibleEnvironmentsCollapsed(): boolean {
    const environments = this.sortedEnvironments;
    return environments.length > 0 && environments.every((envName) => this.collapsedEnvironments.has(envName));
  }

  // Edit functionality properties
  isEditModalOpen: boolean = false;
  editingEnvironment: string | null = null;
  editForm: Record<string, string> = {};
  isUpdating: boolean = false;
  isCreateMode: boolean = false;
  
  // Delete functionality properties
  deletingEnvironment: string | null = null;
  isDeleting: boolean = false;

  get isUserAdmin(): boolean {
    return this.authService.isLoggedIn();
  }

  get isUserSuperAdmin(): boolean {
    return this.authService.currentUser()?.isSuperAdmin ?? false;
  }

  constructor(private apiService: ApiService, private authService: AuthService) {}

  ngOnInit(): void {
    this.loadData();
    
    // Auto-refresh every 2 minutes (120000 ms)
    this.refreshSubscription = interval(120000).subscribe(() => {
      this.loadData(false); // Silent refresh (no loading spinner)
    });
  }

  ngOnDestroy(): void {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
  }

  async loadData(showLoading: boolean = true): Promise<void> {
    try {
      if (showLoading) {
        this.isLoading = true;
      }
      this.error = null;
      
      // Call the API endpoint that returns DashboardEnvironments interface
      const response = await this.apiService.request<DashboardEnvironments>('GET', '/api/envs-dashboard/details');
      
      this.dashboardData = response;
      this.lastUpdated = new Date().toLocaleString();
      
    } catch (error: any) {
      console.error('Failed to load environment dashboard data:', error);
      this.error = error?.message || 'Failed to load environment data';
    } finally {
      this.isLoading = false;
    }
  }

  async forceRefresh(): Promise<void> {
    try {
      this.isLoading = true;
      
      // Trigger server-side cache refresh
      await this.apiService.request('POST', '/api/envs-dashboard/refresh');
      
      // Wait a moment for the refresh to process, then reload
      setTimeout(() => this.loadData(false), 1000);
      
    } catch (error: any) {
      console.error('Failed to force refresh:', error);
      this.error = 'Failed to refresh data';
      this.isLoading = false;
    }
  }

  get sortedEnvironments(): string[] {
    if (!this.dashboardData?.qa_environments) return [];
    
    let environments = [...this.dashboardData.qa_environments];
    
    // Apply search filter if search query exists
    if (this.searchQuery.trim()) {
      const query = this.searchQuery.toLowerCase().trim();
      environments = environments.filter(envName => {
        const env = this.getEnvironment(envName);
        if (!env) return false;
        
        // Search across multiple fields
        const searchFields = [
          envName,
          env.sit_env,
          env.isam_env,
          env.env_allocation,
          env.ui_version,
          env.bos_version,
          env.ui_deployment_branch,
          env.bos_deployment_branch,
          env.ui_deployment_status,
          env.bos_deployment_status,
          env.deployment_times
        ];
        
        return searchFields.some(field => 
          field && field.toLowerCase().includes(query)
        );
      });
    }
    
    // Natural sort to handle numeric values properly (QA1, QA2, QA10, etc.)
    return environments.sort((a, b) => {
      // Extract base name and numeric part (e.g., "QA1_Blue" -> "QA", "1", "_Blue")
      const parseEnvName = (name: string) => {
        const match = name.match(/^([A-Za-z]+)(\d+)(.*)$/);
        if (match) {
          return {
            prefix: match[1], // "QA"
            number: parseInt(match[2], 10), // 1, 2, 10, etc.
            suffix: match[3] // "_Blue", "_Green", etc.
          };
        }
        return { prefix: name, number: 0, suffix: '' };
      };
      
      const parsedA = parseEnvName(a);
      const parsedB = parseEnvName(b);
      
      // First sort by prefix (QA, DEV, etc.)
      if (parsedA.prefix !== parsedB.prefix) {
        return parsedA.prefix.localeCompare(parsedB.prefix);
      }
      
      // Then sort by numeric value
      if (parsedA.number !== parsedB.number) {
        return parsedA.number - parsedB.number;
      }
      
      // Finally sort by suffix
      return parsedA.suffix.localeCompare(parsedB.suffix);
    });
  }

  getEnvironment(envName: string): EnvironmentConfig | null {
    return this.dashboardData?.environments?.[envName] || null;
  }

  getStatusClass(status: string): string {
    if (!status || status === 'NA') return 'unknown';
    
    const statusLower = status.toLowerCase();
    if (statusLower.includes('completed') || statusLower.includes('success')) return 'success';
    if (statusLower.includes('failed') || statusLower.includes('error')) return 'error';
    if (statusLower.includes('progress') || statusLower.includes('running')) return 'warning';
    return 'info';
  }

  formatTimestamp(timestamp: string): string {
    if (!timestamp || timestamp === 'NA') return 'Not available';
    
    return timestamp.replace('_', ' ');
  }

  formatStatusText(status: string): string {
    if (!status || status === 'NA') return status;
    
    // Remove underscores and split into words
    const words = status.replace(/_/g, ' ').split(' ');
    
    // Capitalize first letter of each word
    const formattedWords = words.map(word => 
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    );
    
    return formattedWords.join(' ');
  }

  clearSearch(): void {
    this.searchQuery = '';
  }

  getDisplayName(envName: string): string {
    return envName
      .replace(/ENV_LIBS-RELEASE-LOCAL/, 'ENV LIBS RELEASE')
      .replace(/_/g, ' ')
      .replace(/-/g, ' ');
  }

  trackEnvironment(index: number, envName: string): string {
    return envName;
  }

  openEditModal(envName: string): void {
    if (!this.isUserAdmin) {
      this.error = 'Only administrators can edit environment details';
      return;
    }

    const environment = this.getEnvironment(envName);
    if (!environment) {
      this.error = 'Environment not found';
      return;
    }

    this.isCreateMode = false;
    this.editingEnvironment = envName;
    // Copy only the editable fields (exclude build/deployment status fields)
    this.editForm = {
      isam_env: environment.isam_env || '',
      sit_env: environment.sit_env || '',
      env_allocation: environment.env_allocation || '',
      url: environment.url || '',
      ui_config: environment.ui_config || '',
      bos_config: environment.bos_config || '',
      application_logs: environment.application_logs || '',
      ui_build_job: environment.ui_build_job || '',
      bos_build_job: environment.bos_build_job || '',
      ui_deployment_job: environment.ui_deployment_job || '',
      bos_deployment_job: environment.bos_deployment_job || '',
      deployment_job: (environment as any).deployment_job || '',
      deployment_times: environment.deployment_times || ''
    };
    this.isEditModalOpen = true;
    this.error = null;
  }

  openCreateModal(): void {
    if (!this.isUserAdmin) {
      this.error = 'Only administrators can create new environments';
      return;
    }

    this.isCreateMode = true;
    this.editingEnvironment = null;
    // Initialize with empty form for new environment
    this.editForm = {
      envName: '',
      isam_env: '',
      sit_env: '',
      env_allocation: '',
      url: '',
      ui_config: '',
      bos_config: '',
      application_logs: '',
      ui_build_job: '',
      bos_build_job: '',
      ui_deployment_job: '',
      bos_deployment_job: '',
      deployment_job: '',
      deployment_times: ''
    };
    this.isEditModalOpen = true;
    this.error = null;
  }

  closeEditModal(): void {
    this.isEditModalOpen = false;
    this.editingEnvironment = null;
    this.editForm = {};
    this.isUpdating = false;
    this.isCreateMode = false;
    this.error = null;
  }

  async saveEnvironment(): Promise<void> {
    if (!this.isUserAdmin) {
      return;
    }

    try {
      this.isUpdating = true;
      this.error = null;

      if (this.isCreateMode) {
        // Creating new environment
        const envName = this.editForm['envName']?.trim();
        if (!envName) {
          this.error = 'Environment name is required';
          return;
        }

        // Validate required fields for new environment
        const missingFields = this.requiredFields.filter(field => !this.editForm[field]?.trim());
        if (missingFields.length > 0) {
          this.error = `Please fill in required fields: ${missingFields.map(f => this.getFieldLabel(f)).join(', ')}`;
          return;
        }

        // Prepare environment configuration (exclude envName from config)
        const environmentConfig: Record<string, string> = {};
        Object.entries(this.editForm).forEach(([key, value]) => {
          if (key !== 'envName' && value && value.trim() !== '') {
            environmentConfig[key] = value.trim();
          }
        });

        // Set defaults for optional fields if not provided
        const defaults = {
          ui_config: environmentConfig['ui_config'] || `${environmentConfig['url']}/banking/digital/configs/cdb-app-properties.json`,
          bos_config: environmentConfig['bos_config'] || '',
          application_logs: environmentConfig['application_logs'] || '',
          ui_build_job: environmentConfig['ui_build_job'] || 'https://dev.azure.com/BMO-Prod/OLB_MOB_CDB_714/_build',
          bos_build_job: environmentConfig['bos_build_job'] || 'https://dev.azure.com/BMO-Prod/OLB_MOB_CDB_714/_build',
          deployment_times: environmentConfig['deployment_times'] || 'adhoc'
        };

        const finalConfig = { ...environmentConfig, ...defaults };

        // Call the create API
        await this.apiService.request(
          'POST', 
          '/api/envs-dashboard/environment',
          { envName, environmentConfig: finalConfig }
        );
      } else {
        // Updating existing environment
        if (!this.editingEnvironment) {
          this.error = 'No environment selected for editing.';
          return;
        }

        // Validate required fields for existing environment
        const missingFields = this.requiredFields.filter(
          field => field in this.editForm && !this.editForm[field]?.trim()
        );
        if (missingFields.length > 0) {
          this.error = `Please fill in required fields: ${missingFields.map(f => this.getFieldLabel(f)).join(', ')}`;
          return;
        }

        // Remove empty fields (except overridden fields) from the update payload
        const updates: Record<string, string> = {};
        Object.entries(this.editForm).forEach(([key, value]) => {
          if (key !== 'envName' && (value && value.trim() !== '' || this.overriddenFields.includes(key))) {
            updates[key] = value.trim();
          }
        });

        if (Object.keys(updates).length === 0) {
          this.error = 'No valid updates provided';
          return;
        }

        // Call the update API
        await this.apiService.request(
          'PUT', 
          `/api/envs-dashboard/environment/${this.editingEnvironment}`,
          updates
        );
      }

      // Success - refresh data and close modal
      setTimeout(() => {
        this.loadData(false); // Refresh data after a short delay
      }, 1000);
      
      this.closeEditModal();
      
    } catch (error: any) {
      console.error('Failed to save environment:', error);
      this.error = error?.message || `Failed to ${this.isCreateMode ? 'create' : 'update'} environment`;
    } finally {
      this.isUpdating = false;
    }
  }

  openDeleteConfirmation(envName: string): void {
    if (!this.isUserSuperAdmin) {
      this.error = 'Only super administrators can delete environments';
      return;
    }

    const confirmed = confirm(
      `⚠️ Warning: This action will permanently remove the "${envName}" environment and cannot be undone.\n\nAre you sure you want to delete this environment?`
    );

    if (confirmed) {
      this.deleteEnvironment(envName);
    }
  }

  async deleteEnvironment(envName: string): Promise<void> {
    if (!this.isUserSuperAdmin) {
      this.error = 'Only super administrators can delete environments';
      return;
    }

    try {
      this.isDeleting = true;
      this.deletingEnvironment = envName;
      this.error = null;

      // Call the delete API
      await this.apiService.request(
        'DELETE',
        `/api/envs-dashboard/environment/${envName}`,
        {}
      );

      // Success - refresh data after a short delay
      setTimeout(() => {
        this.loadData(false); // Refresh data after a short delay
      }, 1000);

    } catch (error: any) {
      console.error('Failed to delete environment:', error);
      this.error = error?.message || 'Failed to delete environment';
    } finally {
      this.isDeleting = false;
      this.deletingEnvironment = null;
    }
  }

  getObjectKeys(obj: any): string[] {
    return Object.keys(obj || {});
  }

  getFieldLabel(fieldKey: string): string {
    const labels: Record<string, string> = {
      envName: 'Environment Name',
      isam_env: 'ISAM Environment',
      sit_env: 'SIT Environment', 
      env_allocation: 'Environment Allocation',
      url: 'Application URL',
      ui_config: 'UI Config URL',
      bos_config: 'BOS Config URL',
      application_logs: 'Application Logs URL',
      ui_build_job: 'UI Build Job URL',
      bos_build_job: 'BOS Build Job URL',
      ui_deployment_job: 'UI Deployment Job URL',
      bos_deployment_job: 'BOS Deployment Job URL',
      deployment_job: 'Deployment Job URL',
      deployment_times: 'Deployment Times'
    };
    return labels[fieldKey] || fieldKey;
  }
  
  isRequiredField(fieldKey: string): boolean {
    return this.requiredFields.includes(fieldKey);
  }

selectedFlagsEnvironment: string | null = null;
flagSearch = '';
flagsResult: LaunchDarklyFlagsResult | null = null;
isFlagsLoading = false;
private flagsRequestId = 0;

async openFlagsModal(envName: string): Promise<void> {
  const requestId = ++this.flagsRequestId;
  this.flagSearch = '';
  this.selectedFlagsEnvironment = envName;
  this.flagsResult = null;
  this.isFlagsLoading = true;

  try {
    const result = await this.apiService.request<LaunchDarklyFlagsResult>(
      'GET',
      `/api/envs-dashboard/environment/${encodeURIComponent(envName)}/flags`
    );
    if (requestId === this.flagsRequestId) this.flagsResult = result;
  } catch (error) {
    console.error('Failed to load LaunchDarkly flags:', error);
    if (requestId === this.flagsRequestId) {
      this.flagsResult = { status: 'error', message: 'Unable to load LaunchDarkly flags.' };
    }
  } finally {
    if (requestId === this.flagsRequestId) this.isFlagsLoading = false;
  }
}

closeFlagsModal(): void {
  this.flagsRequestId++;
  this.selectedFlagsEnvironment = null;
  this.flagsResult = null;
  this.isFlagsLoading = false;
}
  
filterFlags(flags: LaunchDarklyFlag[]): LaunchDarklyFlag[] {
  const search = this.flagSearch.trim().toLowerCase();
  return flags
    .filter(flag => flag.name.toLowerCase().includes(search)||
      (flag.tags?.some(tag => tag.toLowerCase().includes(search)) ?? false)
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

}
