
import {
  Component,
  OnInit,
  OnDestroy,
  HostListener
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import {
  AuthService,
  StudentDetails
} from '../../core/services/auth.service';

import {
  StudentLibraryApiService,
  StudentLibraryBook,
  StudentBookRequest,
  StudentIssuedBook,
  StudentLibraryHistory,
  StudentLibraryNotification
} from '../../core/services/student-library-api.service';

// ==========================================
// DASHBOARD VIEW INTERFACES
// ==========================================

interface DashboardBook {
  id: number;
  title: string;
  author: string;
  category: string;
  isbn: string;
  availableCopies: number;
  totalCopies: number;
  cover: string;
}

interface DashboardRequest {
  id: number;
  bookId: number;
  bookTitle: string;
  requestDate: string;
  status: string;
}

interface DashboardIssuedBook {
  id: number;
  bookId: number;
  bookTitle: string;
  issueDate: string;
  returnDate: string;
  dueDate: string;
  status: string;
}

interface DashboardHistory {
  id: number;
  bookTitle: string;
  issueDate: string;
  returnDate: string;
  status: string;
  action: string;
  actionDate: string;
}

@Component({
  selector: 'app-student-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './student-dashboard.html',
  styleUrls: ['./student-dashboard.css']
})
export class StudentDashboard implements OnInit, OnDestroy {

  // ==========================================
  // STUDENT DETAILS
  // ==========================================

  student: StudentDetails | null = null;

  activePage = 'Dashboard';

  // ==========================================
  // LIBRARY DATA
  // ==========================================

  books: DashboardBook[] = [];

  requests: DashboardRequest[] = [];

  issuedBooks: DashboardIssuedBook[] = [];

  history: DashboardHistory[] = [];

  notificationItems: StudentLibraryNotification[] = [];

  // ==========================================
  // LOADING STATES
  // ==========================================

  loadingBooks = false;

  loadingRequests = false;

  loadingIssuedBooks = false;

  loadingHistory = false;

  loadingNotifications = false;

  // ==========================================
  // BOOK SEARCH AND FILTER
  // ==========================================

  searchText = '';

  selectedCategory = 'All Categories';

  availabilityFilter = 'all';

  sortBy = 'title';

  // ==========================================
  // BOOK SELECTION
  // ==========================================

  selectedBookIds: number[] = [];

  // ==========================================
  // PROFILE PHOTO
  // ==========================================

  photoPreview = '';

  // ==========================================
  // MESSAGES
  // ==========================================

  message = '';

  messageType: 'success' | 'error' = 'success';

  sendingRequest = false;

  // ==========================================
  // TIMERS
  // ==========================================

  private inactivityTimer?: ReturnType<typeof setTimeout>;

  private readonly INACTIVITY_LIMIT = 15 * 1000;

  // ==========================================
  // SIDEBAR MENU
  // ==========================================

  menuItems = [
    'Dashboard',
    'My Profile',
    'Available Books',
    'My Book Requests',
    'My Issued Books',
    'Return Books',
    'Issue / Return History',
    'Notifications'
  ];

  // ==========================================
  // CONSTRUCTOR
  // ==========================================

  constructor(
    private auth: AuthService,
    private router: Router,
    private studentApi: StudentLibraryApiService
  ) {}

  // ==========================================
  // INITIALIZATION
  // ==========================================

  ngOnInit(): void {

    if (
      !this.auth.isLoggedIn() ||
      this.auth.getUserRole() !== 'STUDENT'
    ) {
      this.redirectToLogin();
      return;
    }

    this.student = this.auth.getStudent();

    if (!this.student) {
      this.redirectToLogin();
      return;
    }

    this.photoPreview =
      this.student.photo ||
      localStorage.getItem('studentProfilePhoto') ||
      '';

    this.refreshData();

    this.resetInactivityTimer();
  }

  // ==========================================
  // USER ACTIVITY DETECTION
  // ==========================================

  @HostListener('document:mousemove')
  @HostListener('document:click')
  @HostListener('document:keydown')
  @HostListener('document:scroll')
  @HostListener('document:touchstart')
  @HostListener('document:wheel')
  handleUserActivity(): void {

    if (!this.auth.isLoggedIn()) {
      return;
    }

    this.resetInactivityTimer();
  }

  // ==========================================
  // RESET INACTIVITY TIMER
  // ==========================================

  private resetInactivityTimer(): void {

    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
    }

    this.inactivityTimer = setTimeout(() => {

      this.showMessage(
        'Your session expired due to inactivity. Please login again.',
        'error'
      );

      this.logoutAndRedirect();

    }, this.INACTIVITY_LIMIT);
  }

  // ==========================================
  // CLEAR TIMERS
  // ==========================================

  private clearAllTimers(): void {

    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = undefined;
    }
  }

  // ==========================================
  // LOGOUT AND REDIRECT
  // ==========================================

  private logoutAndRedirect(): void {

    this.clearAllTimers();

    this.auth.logout();

    this.router.navigate(
      ['/student/login'],
      { replaceUrl: true }
    );
  }

  // ==========================================
  // REDIRECT TO LOGIN
  // ==========================================

  private redirectToLogin(): void {

    this.clearAllTimers();

    this.router.navigate(
      ['/student/login'],
      { replaceUrl: true }
    );
  }

  // ==========================================
  // COMPONENT DESTROY
  // ==========================================

  ngOnDestroy(): void {

    this.clearAllTimers();
  }

  // ==========================================
  // STUDENT NAME
  // ==========================================

  get studentName(): string {

    return (
      this.student?.studentName ||
      this.student?.name ||
      'Student'
    );
  }

  // ==========================================
  // STUDENT MOBILE NUMBER
  // ==========================================

  get mobileNumber(): string {

    return this.student?.mobileNumber || '';
  }

  // ==========================================
  // STUDENT DEPARTMENT
  // ==========================================

  get department(): string {

    return this.student?.department || 'Not available';
  }

  // ==========================================
  // STUDENT CLASS
  // ==========================================

  get studentClass(): string {

    return this.student?.studentClass || 'Not available';
  }

  // ==========================================
  // STATUS CONVERSION
  // ==========================================

  private formatStatus(status: string): string {

    const statusMap: Record<string, string> = {
      PENDING: 'Pending',
      APPROVED: 'Approved',
      REJECTED: 'Rejected',
      ISSUED: 'Issued',
      RETURN_REQUESTED: 'Return Requested',
      RETURNED: 'Returned',
      OVERDUE: 'Overdue'
    };

    return statusMap[status] || status;
  }

  // ==========================================
  // DATE FORMATTING
  // ==========================================

  private formatDate(value: string | Date | null): string {

    if (!value) {
      return '-';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '-';
    }

    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  // ==========================================
  // BOOK DATA MAPPING
  // ==========================================

  private mapBook(book: StudentLibraryBook): DashboardBook {

    return {
      id: book.id,
      title: book.title,
      author: book.author || '',
      category: book.category || '',
      isbn: book.isbn || '',
      availableCopies: book.availableCopies,
      totalCopies: book.totalCopies,
      cover: book.cover || '📘'
    };
  }

  // ==========================================
  // REQUEST DATA MAPPING
  // ==========================================

  private mapRequest(
    request: StudentBookRequest
  ): DashboardRequest {

    return {
      id: request.id,
      bookId: request.bookId,
      bookTitle: request.book?.title || 'Unknown Book',
      requestDate: this.formatDate(request.requestDate),
      status: this.formatStatus(request.status)
    };
  }

  // ==========================================
  // ISSUED BOOK DATA MAPPING
  // ==========================================

  private mapIssuedBook(
    item: StudentIssuedBook
  ): DashboardIssuedBook {

    return {
      id: item.id,
      bookId: item.bookId,
      bookTitle: item.book?.title || 'Unknown Book',
      issueDate: this.formatDate(item.issueDate),
      dueDate: this.formatDate(item.dueDate),

      // Existing HTML uses returnDate for its date column.
      // We will correct the HTML to use dueDate separately.
      returnDate: this.formatDate(item.dueDate),

      status: this.formatStatus(item.status)
    };
  }

  // ==========================================
  // HISTORY DATA MAPPING
  // ==========================================

  private mapHistory(
    item: StudentLibraryHistory
  ): DashboardHistory {

    const action = item.action || '';

    const isReturn = action.toUpperCase().includes('RETURN');

    return {
      id: item.id,
      bookTitle: item.book?.title || 'Unknown Book',
      issueDate: isReturn ? '-' : this.formatDate(item.actionDate),
      returnDate: isReturn ? this.formatDate(item.actionDate) : '-',
      status: isReturn ? 'Returned' : action,
      action,
      actionDate: this.formatDate(item.actionDate)
    };
  }

  // ==========================================
  // BOOK CATEGORIES
  // ==========================================

  get categories(): string[] {

    const values = this.books
      .map(book => (book.category || '').trim())
      .filter(Boolean);

    return [
      'All Categories',
      ...Array.from(new Set(values)).sort()
    ];
  }

  // ==========================================
  // FILTERED BOOKS
  // ==========================================

  get filteredBooks(): DashboardBook[] {

    const search = this.searchText.trim().toLowerCase();

    const result = this.books.filter(book => {

      const matchesSearch = !search || [
        book.title,
        book.author,
        book.category,
        book.isbn
      ].some(value =>
        (value || '').toLowerCase().includes(search)
      );

      const matchesCategory =
        this.selectedCategory === 'All Categories' ||
        book.category === this.selectedCategory;

      const matchesAvailability =
        this.availabilityFilter === 'all' ||
        (
          this.availabilityFilter === 'available' &&
          book.availableCopies > 0
        ) ||
        (
          this.availabilityFilter === 'unavailable' &&
          book.availableCopies <= 0
        );

      return (
        matchesSearch &&
        matchesCategory &&
        matchesAvailability
      );
    });

    return result.sort((a, b) => {

      if (this.sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }

      if (this.sortBy === 'author') {
        return a.author.localeCompare(b.author);
      }

      if (this.sortBy === 'available') {
        return b.availableCopies - a.availableCopies;
      }

      return 0;
    });
  }

  // ==========================================
  // SELECTED BOOK COUNT
  // ==========================================

  get selectedCount(): number {

    return this.selectedBookIds.length;
  }

  // ==========================================
  // SELECTED BOOKS
  // ==========================================

  get selectedBooks(): DashboardBook[] {

    return this.books.filter(book =>
      this.selectedBookIds.includes(book.id)
    );
  }

  // ==========================================
  // PENDING REQUESTS
  // ==========================================

  get pendingRequests(): DashboardRequest[] {

    return this.requests.filter(request =>
      request.status === 'Pending'
    );
  }

  // ==========================================
  // ACTIVE ISSUED BOOKS
  // ==========================================

  get activeIssuedBooks(): DashboardIssuedBook[] {

    return this.issuedBooks.filter(book =>
      [
        'Issued',
        'Overdue',
        'Return Requested'
      ].includes(book.status)
    );
  }

  // ==========================================
  // RETURN REQUESTS
  // ==========================================

  get returnRequests(): DashboardIssuedBook[] {

    return this.issuedBooks.filter(book =>
      book.status === 'Return Requested'
    );
  }

  // ==========================================
  // RETURNED BOOKS
  // ==========================================

  get returnedBooks(): DashboardHistory[] {

    return this.history.filter(item =>
      item.action.toUpperCase().includes('RETURN')
    );
  }

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  get notifications(): string[] {

    return this.notificationItems.map(item =>
      `${item.title}: ${item.message}`
    );
  }

  // ==========================================
  // REFRESH ALL LIBRARY DATA
  // ==========================================

  refreshData(): void {

    this.loadBooks();
    this.loadRequests();
    this.loadIssuedBooks();
    this.loadHistory();
    this.loadNotifications();
  }

  // ==========================================
  // LOAD AVAILABLE BOOKS
  // ==========================================

  loadBooks(): void {

    this.loadingBooks = true;

    this.studentApi.getBooks().subscribe({

      next: response => {

        this.books = (response.books || [])
          .map(book => this.mapBook(book));

        this.loadingBooks = false;

      },

      error: error => {

        this.loadingBooks = false;

        this.showMessage(
          this.getErrorMessage(error, 'Unable to load available books.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // LOAD MY REQUESTS
  // ==========================================

  loadRequests(): void {

    this.loadingRequests = true;

    this.studentApi.getMyRequests().subscribe({

      next: response => {

        this.requests = (response.requests || [])
          .map(item => this.mapRequest(item));

        this.loadingRequests = false;

      },

      error: error => {

        this.loadingRequests = false;

        this.showMessage(
          this.getErrorMessage(error, 'Unable to load book requests.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // LOAD ISSUED BOOKS
  // ==========================================

  loadIssuedBooks(): void {

    this.loadingIssuedBooks = true;

    this.studentApi.getMyIssuedBooks().subscribe({

      next: response => {

        this.issuedBooks = (response.issuedBooks || [])
          .map(item => this.mapIssuedBook(item));

        this.loadingIssuedBooks = false;

      },

      error: error => {

        this.loadingIssuedBooks = false;

        this.showMessage(
          this.getErrorMessage(error, 'Unable to load issued books.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // LOAD HISTORY
  // ==========================================

  loadHistory(): void {

    this.loadingHistory = true;

    this.studentApi.getMyHistory().subscribe({

      next: response => {

        this.history = (response.history || [])
          .map(item => this.mapHistory(item));

        this.loadingHistory = false;

      },

      error: error => {

        this.loadingHistory = false;

        this.showMessage(
          this.getErrorMessage(error, 'Unable to load library history.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // LOAD NOTIFICATIONS
  // ==========================================

  loadNotifications(): void {

    this.loadingNotifications = true;

    this.studentApi.getNotifications().subscribe({

      next: response => {

        this.notificationItems = response.notifications || [];

        this.loadingNotifications = false;

      },

      error: error => {

        this.loadingNotifications = false;

        this.showMessage(
          this.getErrorMessage(error, 'Unable to load notifications.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // MARK NOTIFICATION AS READ
  // ==========================================

  markNotificationRead(id: number): void {

    this.studentApi.markNotificationRead(id).subscribe({

      next: () => {

        const notification = this.notificationItems.find(
          item => item.id === id
        );

        if (notification) {
          notification.isRead = true;
        }

      },

      error: error => {

        this.showMessage(
          this.getErrorMessage(error, 'Unable to update notification.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // SIDEBAR NAVIGATION
  // ==========================================

  selectPage(page: string): void {

    this.activePage = page;

    this.message = '';

    this.clearSearch();

    this.selectedBookIds = [];

    this.refreshData();
  }

  // ==========================================
  // CLEAR SEARCH
  // ==========================================

  clearSearch(): void {

    this.searchText = '';

    this.selectedCategory = 'All Categories';

    this.availabilityFilter = 'all';

    this.sortBy = 'title';
  }

  // ==========================================
  // BOOK SELECTION
  // ==========================================

  toggleBookSelection(
    book: DashboardBook,
    checked: boolean
  ): void {

    if (checked && book.availableCopies <= 0) {

      this.showMessage(
        'This book is currently unavailable.',
        'error'
      );

      return;
    }

    if (
      checked &&
      !this.selectedBookIds.includes(book.id)
    ) {

      this.selectedBookIds.push(book.id);

    } else if (!checked) {

      this.selectedBookIds =
        this.selectedBookIds.filter(id => id !== book.id);
    }
  }

  // ==========================================
  // CHECK BOOK SELECTION
  // ==========================================

  isBookSelected(bookId: number): boolean {

    return this.selectedBookIds.includes(bookId);
  }

  // ==========================================
  // SEND SELECTED BOOK REQUESTS
  // ==========================================

  async sendSelectedRequests(): Promise<void> {

    if (this.sendingRequest) {
      return;
    }

    if (!this.selectedBookIds.length) {

      this.showMessage(
        'Please select at least one available book.',
        'error'
      );

      return;
    }

    this.sendingRequest = true;

    const selectedIds = [...this.selectedBookIds];

    let successCount = 0;

    const errors: string[] = [];

    for (const bookId of selectedIds) {

      const book = this.books.find(item =>
        item.id === bookId
      );

      if (!book || book.availableCopies <= 0) {

        errors.push(
          `${book?.title || 'Selected book'} is unavailable.`
        );

        continue;
      }

      try {

        const response = await firstValueFrom(
          this.studentApi.sendBookRequest(bookId)
        );

        if (response.success) {
          successCount++;
        } else {
          errors.push(
            response.message || `Request failed for ${book.title}.`
          );
        }

      } catch (error) {

        errors.push(
          this.getErrorMessage(
            error,
            `Request failed for ${book.title}.`
          )
        );
      }
    }

    this.selectedBookIds = [];

    this.sendingRequest = false;

    this.refreshData();

    if (successCount > 0 && errors.length === 0) {

      this.showMessage(
        `Successfully sent ${successCount} book request(s) to the librarian!`,
        'success'
      );

    } else if (successCount > 0) {

      this.showMessage(
        `${successCount} request(s) sent successfully. ${errors.join(' ')}`,
        'error'
      );

    } else {

      this.showMessage(
        errors.join(' ') || 'Unable to send book request.',
        'error'
      );
    }
  }

  // ==========================================
  // RETURN BOOK REQUEST
  // ==========================================

  sendReturnRequest(book: DashboardIssuedBook): void {

    this.studentApi.requestReturn(book.id).subscribe({

      next: response => {

        if (response.success) {

          this.refreshData();

          this.showMessage(
            response.message ||
            'Return request sent successfully to the librarian.',
            'success'
          );

        }
      },

      error: error => {

        this.showMessage(
          this.getErrorMessage(error, 'Unable to submit return request.'),
          'error'
        );
      }
    });
  }

  // ==========================================
  // UPLOAD PROFILE PHOTO
  // ==========================================

  uploadPhoto(event: Event): void {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file) {
      return;
    }

    if (
      ![
        'image/jpeg',
        'image/png',
        'image/webp'
      ].includes(file.type)
    ) {

      this.showMessage(
        'Please select a JPG, PNG or WEBP image.',
        'error'
      );

      input.value = '';

      return;
    }

    if (file.size > 5 * 1024 * 1024) {

      this.showMessage(
        'Photo must be 5 MB or smaller.',
        'error'
      );

      input.value = '';

      return;
    }

    const reader = new FileReader();

    reader.onload = () => {

      this.photoPreview = reader.result as string;

      localStorage.setItem(
        'studentProfilePhoto',
        this.photoPreview
      );

      this.showMessage(
        'Profile photo updated successfully.',
        'success'
      );
    };

    reader.onerror = () => {

      this.showMessage(
        'Unable to read the selected photo.',
        'error'
      );
    };

    reader.readAsDataURL(file);
  }

  // ==========================================
  // ERROR MESSAGE HELPER
  // ==========================================

  private getErrorMessage(
    error: unknown,
    fallback: string
  ): string {

    if (error instanceof HttpErrorResponse) {

      return error.error?.message || fallback;
    }

    if (error instanceof Error) {

      return error.message;
    }

    return fallback;
  }

  // ==========================================
  // DISPLAY MESSAGE
  // ==========================================

  showMessage(
    message: string,
    type: 'success' | 'error'
  ): void {

    this.message = message;

    this.messageType = type;
  }

  // ==========================================
  // MANUAL LOGOUT
  // ==========================================

  logout(): void {

    this.logoutAndRedirect();
  }

}

