
import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { readSheet as readXlsxFile } from 'read-excel-file/browser';

import {
  firstValueFrom,
  timeout
} from 'rxjs';

import { finalize } from 'rxjs/operators';

import {
  LibraryDemoService,
  LibraryBook,
  NewBook,
  LibraryStudent,
  NewStudent,
  BookRequest,
  IssuedBook,
  LibraryNotification
} from '../../core/services/library-demo.service';

import {
  BookApiService
} from '../../core/services/book-api.service';

import {
  StudentApiService
} from '../../core/services/student-api.service';

import {
  AuthService,
  PendingFaceRegistration
} from '../../core/services/auth.service';

// ==========================================
// EXCEL IMPORT INTERFACES
// ==========================================

interface ImportRowError {
  row: number;
  title: string;
  reason: string;
}

interface BookImportReport {
  total: number;
  added: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: ImportRowError[];
}

interface StudentImportRowError {
  row: number;
  message: string;
}

interface StudentImportReport {
  total: number;
  added: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: StudentImportRowError[];
}

// ==========================================
// COMPONENT
// ==========================================

@Component({
  selector: 'app-librarian-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './librarian-dashboard.html',
  styleUrl: './librarian-dashboard.css'
})
export class LibrarianDashboard implements OnInit, OnDestroy {

  // ==========================================
  // BASIC COMPONENT PROPERTIES
  // ==========================================

  librarianName = 'Librarian';

  activePage = 'Dashboard';

  searchText = '';

  message = '';

  messageType: 'success' | 'error' = 'success';

  importing = false;

  loadingBooks = false;

  savingBook = false;

  loadingStudents = false;

  savingStudent = false;

  // ==========================================
  // FACE REGISTRATION PROPERTIES
  // ==========================================

  pendingFaceRegistrations: PendingFaceRegistration[] = [];

  loadingFaceRegistrations = false;

  processingFaceRegistrationId: number | null = null;

  // ==========================================
  // EXCEL REPORTS
  // ==========================================

  importReport: BookImportReport | null = null;

  studentImportReport: StudentImportReport | null = null;

  // ==========================================
  // SIDEBAR MENU
  // ==========================================

  menuItems: string[] = [
    'Dashboard',
    'Manage Books',
    'Manage Students',
    'Face Registration Approvals',
    'Book Requests',
    'Issue Books',
    'Return Books',
    'Overdue Books',
    'Student History',
    'Reports'
  ];

  // ==========================================
  // DASHBOARD DATA
  // ==========================================

  books: LibraryBook[] = [];

  students: LibraryStudent[] = [];

  requests: BookRequest[] = [];

  issuedBooks: IssuedBook[] = [];

  history: IssuedBook[] = [];

  notifications: LibraryNotification[] = [];

  // ==========================================
  // NOTIFICATION PROPERTIES
  // ==========================================

  showNotificationPanel = false;

  latestRequestPopup: BookRequest | null = null;

  unreadRequestIds: number[] = [];
  latestReturnRequestPopup: IssuedBook | null = null;

unreadReturnRequestIds: number[] = [];

private knownReturnRequestIds = new Set<number>();

private returnRequestPollingInitialized = false;

private readonly UNREAD_RETURN_REQUESTS_KEY =
  'central_library_librarian_unread_return_requests';

  private knownRequestIds = new Set<number>();

  private requestPollTimer: ReturnType<typeof setInterval> | null = null;

  private isPollingRequests = false;

  private requestPollingInitialized = false;

  private isPollingFaceApprovals = false;

  private readonly UNREAD_REQUESTS_KEY =
    'central_library_librarian_unread_requests';

  private readonly REQUEST_POLL_INTERVAL = 2000;

  // ==========================================
  // BOOK FORM
  // ==========================================

  showBookForm = false;

  editingBookId: number | null = null;

  private readonly emptyBook: NewBook = {
    title: '',
    author: '',
    category: '',
    isbn: '',
    totalCopies: 1,
    availableCopies: 1,
    cover: '📚'
  };

  newBook: NewBook = {
    ...this.emptyBook
  };

  // ==========================================
  // STUDENT FORM
  // ==========================================

  showStudentForm = false;

  editingStudentId: number | null = null;

  private readonly emptyStudent: NewStudent = {
    studentName: '',
    mobileNumber: '',
    email: '',
    department: '',
    studentClass: ''
  };

  newStudent: NewStudent = {
    ...this.emptyStudent
  };

  // ==========================================
  // CONSTRUCTOR
  // ==========================================

  constructor(
    private libraryDemoService: LibraryDemoService,
    private bookApi: BookApiService,
    private studentApi: StudentApiService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  // ==========================================
  // COMPONENT INITIALIZATION
  // ==========================================

  ngOnInit(): void {

    const librarian = this.authService.getLibrarian();

    if (librarian) {
      const details = librarian as any;

      this.librarianName =
        details.name ||
        details.librarianName ||
        details.username ||
        'Librarian';
    }

    this.refreshAll();

    this.loadUnreadRequestNotifications();

    this.refreshPendingFaceApprovalCount();

    this.refreshIssuedBooksForBadges();

    this.cdr.detectChanges();

    this.requestPollTimer = setInterval(() => {

      this.checkForNewBookRequests();

      this.refreshPendingFaceApprovalCount();

      this.refreshIssuedBooksForBadges();

    }, this.REQUEST_POLL_INTERVAL);
  }

  // ==========================================
  // COMPONENT DESTROY
  // ==========================================

  ngOnDestroy(): void {

    if (this.requestPollTimer) {
      clearInterval(this.requestPollTimer);
      this.requestPollTimer = null;
    }

  }

  // ==========================================
  // REFRESH ALL DASHBOARD DATA
  // ==========================================

  refreshAll(): void {

  this.refreshBooks();

  this.refreshStudents();

  this.refreshRequests(false);

  // Load issued books from backend
  this.refreshIssuedBooksForBadges();

  // Keep existing history and notifications
  this.history =
    this.libraryDemoService.getHistory();

  this.notifications =
    this.libraryDemoService.getNotifications();

  this.cdr.detectChanges();
}
  // ==========================================
  // REFRESH BOOKS
  // ==========================================

  refreshBooks(): void {

    this.loadingBooks = true;

    this.bookApi.getBooks()
      .pipe(
        timeout(15000),
        finalize(() => {
          this.loadingBooks = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: books => {

          this.books = Array.isArray(books)
            ? books
            : [];

          this.cdr.detectChanges();
        },

        error: error => {

          console.error('Unable to load books:', error);

          this.showMessage(
            'Unable to load books from the server.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // REFRESH STUDENTS
  // ==========================================

  refreshStudents(): void {

    this.loadingStudents = true;

    this.studentApi.getStudents()
      .pipe(
        timeout(15000),
        finalize(() => {
          this.loadingStudents = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: students => {

          this.students = Array.isArray(students)
            ? students
            : [];

          this.cdr.detectChanges();
        },

        error: error => {

          console.error('Unable to load students:', error);

          this.showMessage(
            'Unable to load students from the server.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // REFRESH BOOK REQUESTS
  // ==========================================

  refreshRequests(showError = true): void {

  this.bookApi.getBookRequests()
    .pipe(timeout(15000))
    .subscribe({

      next: requests => {

        this.requests = this.sortRequestsForDisplay(
          Array.isArray(requests) ? requests : []
        );

        // Refresh issued books from backend
        this.refreshIssuedBooksForBadges();

        this.cdr.detectChanges();
      },

      error: error => {

        console.error(
          'Unable to load book requests:',
          error
        );

        if (showError) {
          this.showMessage(
            'Unable to load book requests.',
            'error'
          );
        }
      }

    });
}

  // ==========================================
  // SORT BOOK REQUESTS
  // ==========================================

  private sortRequestsForDisplay(
    requests: BookRequest[]
  ): BookRequest[] {

    return [...requests].sort((a, b) => {

      const aPending = a.status === 'Pending';

      const bPending = b.status === 'Pending';

      if (aPending && !bPending) {
        return -1;
      }

      if (!aPending && bPending) {
        return 1;
      }

      const dateDifference =
        this.getRequestTimestamp(b.requestDate) -
        this.getRequestTimestamp(a.requestDate);

      if (dateDifference !== 0) {
        return dateDifference;
      }

      return b.id - a.id;

    });
  }

  // ==========================================
  // REQUEST DATE CONVERSION
  // ==========================================

  private getRequestTimestamp(requestDate: string): number {

    if (!requestDate) {
      return 0;
    }

    const directDate = new Date(requestDate);

    if (!Number.isNaN(directDate.getTime())) {
      return directDate.getTime();
    }

    let match = requestDate.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/
    );

    if (match) {

      return new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      ).getTime();
    }

    match = requestDate.match(
      /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/
    );

    if (match) {

      return new Date(
        Number(match[3]),
        Number(match[2]) - 1,
        Number(match[1])
      ).getTime();
    }

    return 0;
  }

  // ==========================================
  // CHECK NEW BOOK REQUESTS
  // ==========================================

  checkForNewBookRequests(): void {

    if (this.isPollingRequests) {
      return;
    }

    this.isPollingRequests = true;

    this.bookApi.getBookRequests()
      .pipe(
        timeout(15000),
        finalize(() => {
          this.isPollingRequests = false;
        })
      )
      .subscribe({

        next: requests => {

          const latestRequests = Array.isArray(requests)
            ? requests
            : [];

          const currentIds = new Set(
            latestRequests.map(request => request.id)
          );

          if (!this.requestPollingInitialized) {

            this.knownRequestIds = currentIds;

            this.requestPollingInitialized = true;

            this.requests = this.sortRequestsForDisplay(
              latestRequests
            );

            this.cdr.detectChanges();

            return;
          }

          const newRequests = latestRequests.filter(
            request =>
              !this.knownRequestIds.has(request.id)
          );

          this.knownRequestIds = currentIds;

          if (newRequests.length > 0) {

            const newestRequest = this.sortRequestsForDisplay(
              newRequests
            )[0];

            this.latestRequestPopup = newestRequest;

            this.addUnreadRequestIds(
              newRequests.map(request => request.id)
            );

            this.showNotificationPanel = false;
          }

          this.requests = this.sortRequestsForDisplay(
            latestRequests
          );

          this.cdr.detectChanges();
        },

        error: error => {
          console.error(
            'Book request polling failed:',
            error
          );
        }

      });
  }

  // ==========================================
  // LOAD UNREAD REQUEST NOTIFICATIONS
  // ==========================================

  loadUnreadRequestNotifications(): void {

  try {

    const saved = localStorage.getItem(
      this.UNREAD_REQUESTS_KEY
    );

    if (saved) {

      const parsed = JSON.parse(saved);

      this.unreadRequestIds = Array.isArray(parsed)
        ? parsed.map(Number).filter(Number.isFinite)
        : [];

    }

    const savedReturns = localStorage.getItem(
      this.UNREAD_RETURN_REQUESTS_KEY
    );

    if (savedReturns) {

      const parsedReturns = JSON.parse(savedReturns);

      this.unreadReturnRequestIds = Array.isArray(parsedReturns)
        ? parsedReturns.map(Number).filter(Number.isFinite)
        : [];

    }

  } catch (error) {

    console.error(
      'Unable to load unread notifications:',
      error
    );

    this.unreadRequestIds = [];
    this.unreadReturnRequestIds = [];

  }
}
  // ==========================================
  // SAVE UNREAD NOTIFICATIONS
  // ==========================================

 private saveUnreadRequestNotifications(): void {

  localStorage.setItem(
    this.UNREAD_REQUESTS_KEY,
    JSON.stringify(this.unreadRequestIds)
  );

  localStorage.setItem(
    this.UNREAD_RETURN_REQUESTS_KEY,
    JSON.stringify(this.unreadReturnRequestIds)
  );
}

  // ==========================================
  // ADD UNREAD REQUEST IDS
  // ==========================================

  private addUnreadRequestIds(ids: number[]): void {

    const combined = new Set([
      ...this.unreadRequestIds,
      ...ids
    ]);

    this.unreadRequestIds = [...combined];

    this.saveUnreadRequestNotifications();
  }

  // ==========================================
  // UNREAD REQUEST COUNT
  // ==========================================

  get unreadRequestCount(): number {
  return (
    this.unreadRequestIds.length +
    this.unreadReturnRequestIds.length
  );
}

  // ==========================================
  // NOTIFICATION PANEL
  // ==========================================

  toggleNotificationPanel(): void {

    this.showNotificationPanel =
      !this.showNotificationPanel;

    if (this.showNotificationPanel) {
      this.markNotificationsRead();
    }
  }

  openBookRequests(): void {

    this.activePage = 'Book Requests';

    this.showNotificationPanel = false;

    this.latestRequestPopup = null;

    this.markNotificationsRead();

    this.refreshRequests();
  }

  closeRequestPopup(): void {

    this.latestRequestPopup = null;
  }

  markNotificationsRead(): void {
  this.unreadRequestIds = [];
  this.unreadReturnRequestIds = [];

  this.saveUnreadRequestNotifications();
}
closeReturnRequestPopup(): void {

  this.latestReturnRequestPopup = null;
}

openReturnRequests(): void {

  this.latestReturnRequestPopup = null;

  this.selectPage('Return Books');
}
  // ==========================================
  // FACE REGISTRATION COUNT
  // ==========================================

  refreshPendingFaceApprovalCount(): void {

    if (this.isPollingFaceApprovals) {
      return;
    }

    this.isPollingFaceApprovals = true;

    this.authService.getPendingFaceRegistrations()
      .pipe(
        timeout(15000),
        finalize(() => {
          this.isPollingFaceApprovals = false;
        })
      )
      .subscribe({

        next: response => {

          this.pendingFaceRegistrations =
            Array.isArray(response?.students)
              ? response.students
              : [];

          this.cdr.detectChanges();
        },

        error: error => {

          console.error(
            'Face registration count failed:',
            error
          );
        }

      });
  }

  // ==========================================
  // LOAD PENDING FACE REGISTRATIONS
  // ==========================================

  loadPendingFaceRegistrations(): void {

    this.loadingFaceRegistrations = true;

    this.authService.getPendingFaceRegistrations()
      .pipe(
        timeout(15000),
        finalize(() => {
          this.loadingFaceRegistrations = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: response => {

          this.pendingFaceRegistrations =
            Array.isArray(response?.students)
              ? response.students
              : [];

        },

        error: error => {

          console.error(
            'Unable to load face registrations:',
            error
          );

          this.showMessage(
            'Unable to load pending face registrations.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // APPROVE FACE REGISTRATION
  // ==========================================

  async approveFaceRegistration(
    studentId: number
  ): Promise<void> {

    if (this.processingFaceRegistrationId !== null) {
      return;
    }

    this.processingFaceRegistrationId = studentId;

    try {

      const response = await firstValueFrom(
        this.authService.approveFaceRegistration(studentId)
          .pipe(timeout(15000))
      );

      if (response.success) {

        this.pendingFaceRegistrations =
          this.pendingFaceRegistrations.filter(
            student => student.id !== studentId
          );

        this.showMessage(
          response.message ||
          'Student face registration approved successfully.'
        );

      } else {

        this.showMessage(
          response.message ||
          'Unable to approve registration.',
          'error'
        );
      }

    } catch (error: any) {

      console.error(
        'Face registration approval failed:',
        error
      );

      this.showMessage(
        error?.error?.message ||
        'Face registration approval failed.',
        'error'
      );

    } finally {

      this.processingFaceRegistrationId = null;

      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // REJECT FACE REGISTRATION
  // ==========================================

  async rejectFaceRegistration(
    studentId: number
  ): Promise<void> {

    if (this.processingFaceRegistrationId !== null) {
      return;
    }

    this.processingFaceRegistrationId = studentId;

    try {

      const response = await firstValueFrom(
        this.authService.rejectFaceRegistration(studentId)
          .pipe(timeout(15000))
      );

      if (response.success) {

        this.pendingFaceRegistrations =
          this.pendingFaceRegistrations.filter(
            student => student.id !== studentId
          );

        this.showMessage(
          response.message ||
          'Student face registration rejected.'
        );

      } else {

        this.showMessage(
          response.message ||
          'Unable to reject registration.',
          'error'
        );
      }

    } catch (error: any) {

      console.error(
        'Face registration rejection failed:',
        error
      );

      this.showMessage(
        error?.error?.message ||
        'Face registration rejection failed.',
        'error'
      );

    } finally {

      this.processingFaceRegistrationId = null;

      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // REFRESH ISSUED BOOKS
  // ==========================================

refreshIssuedBooksForBadges(): void {

  this.bookApi.getIssuedBooks()
    .pipe(timeout(15000))
    .subscribe({

      next: books => {

        const latestBooks = Array.isArray(books)
          ? books
          : [];

        const latestReturnRequests = latestBooks.filter(
          book => book.status === 'Return Requested'
        );

        const currentReturnIds = new Set(
          latestReturnRequests.map(book => book.id)
        );

        // First load: remember existing requests without
        // showing notifications for old requests.
        if (!this.returnRequestPollingInitialized) {

          this.knownReturnRequestIds = currentReturnIds;

          this.returnRequestPollingInitialized = true;

        } else {

          // Detect newly submitted return requests.
          const newReturnRequests = latestReturnRequests.filter(
            book => !this.knownReturnRequestIds.has(book.id)
          );

          this.knownReturnRequestIds = currentReturnIds;

          if (newReturnRequests.length > 0) {

            const newestRequest =
              newReturnRequests[newReturnRequests.length - 1];

            this.latestReturnRequestPopup = newestRequest;

            this.unreadReturnRequestIds = [
              ...new Set([
                ...this.unreadReturnRequestIds,
                ...newReturnRequests.map(book => book.id)
              ])
            ];

            this.saveUnreadRequestNotifications();

            this.showNotificationPanel = false;
          }

        }

        this.issuedBooks = latestBooks;

        // Keep existing history and reminders for now.
        this.history = this.libraryDemoService.getHistory();
        this.notifications = this.libraryDemoService.getNotifications();

        this.cdr.detectChanges();

      },

      error: error => {

        console.error(
          'Unable to load issued books:',
          error
        );

      }

    });
}
  // ==========================================
  // SIDEBAR PAGE SELECTION
  // ==========================================

  selectPage(page: string): void {

    this.activePage = page;

    this.showBookForm = false;

    this.showStudentForm = false;

    this.showNotificationPanel = false;

    if (page === 'Manage Books') {
      this.refreshBooks();
    }

    if (page === 'Manage Students') {
      this.refreshStudents();
    }

    if (page === 'Face Registration Approvals') {
      this.loadPendingFaceRegistrations();
    }

    if (page === 'Book Requests') {
      this.refreshRequests();
    }

    if (
      page === 'Issue Books' ||
      page === 'Return Books' ||
      page === 'Overdue Books' ||
      page === 'Student History'
    ) {
      this.refreshIssuedBooksForBadges();
    }
  }

  // ==========================================
  // BACK TO DASHBOARD
  // ==========================================

  backToDashboard(): void {

    this.activePage = 'Dashboard';

    this.showBookForm = false;

    this.showStudentForm = false;
  }

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  get totalBooks(): number {

    return this.books.reduce(
      (total, book) =>
        total + Number(book.totalCopies || 0),
      0
    );
  }

  get totalBookTitles(): number {

    return this.books.length;
  }

  get totalBookCopies(): number {

    return this.totalBooks;
  }

  get totalAvailableCopies(): number {

    return this.books.reduce(
      (total, book) =>
        total + Number(book.availableCopies || 0),
      0
    );
  }

  get totalStudents(): number {

    return this.students.length;
  }

  get totalIssuedBooks(): number {

    return this.issuedBooks.filter(
      book =>
        book.status === 'Issued' ||
        book.status === 'Overdue'
    ).length;
  }

  get totalOverdueBooks(): number {

    return this.overdueBooks.length;
  }

  get pendingBookRequests(): number {

    return this.requests.filter(
      request => request.status === 'Pending'
    ).length;
  }

  get approvedBookRequests(): number {

    return this.requests.filter(
      request => request.status === 'Approved'
    ).length;
  }

  // ==========================================
  // RETURN REQUESTS
  // ==========================================

  get returnRequests(): IssuedBook[] {

    return this.issuedBooks.filter(
      book => book.status === 'Return Requested'
    );
  }

  // ==========================================
  // OVERDUE BOOKS
  // ==========================================

  get overdueBooks(): IssuedBook[] {

    return this.issuedBooks.filter(
      book =>
        book.status === 'Overdue' ||
        (
          book.status === 'Issued' &&
          this.daysLeft(book.returnDate) < 0
        )
    );
  }

  // ==========================================
  // BOOKS DUE SOON
  // ==========================================

  get dueSoonBooks(): IssuedBook[] {

    return this.issuedBooks.filter(book => {

      const remainingDays = this.daysLeft(
        book.returnDate
      );

      return (
        book.status === 'Issued' &&
        remainingDays >= 0 &&
        remainingDays <= 3
      );

    });
  }

  get dueSoonCount(): number {

    return this.dueSoonBooks.length;
  }

  // ==========================================
  // DAYS LEFT UNTIL RETURN
  // ==========================================

  daysLeft(returnDate: string): number {

    if (!returnDate) {
      return 0;
    }

    const today = new Date();

    today.setHours(0, 0, 0, 0);

    const dueDate = new Date(returnDate);

    if (Number.isNaN(dueDate.getTime())) {
      return 0;
    }

    dueDate.setHours(0, 0, 0, 0);

    const difference =
      dueDate.getTime() - today.getTime();

    return Math.ceil(
      difference / (1000 * 60 * 60 * 24)
    );
  }

  // ==========================================
  // FILTERED BOOKS
  // ==========================================

  get filteredBooks(): LibraryBook[] {

    const search = this.searchText
      .trim()
      .toLowerCase();

    if (!search) {
      return this.books;
    }

    return this.books.filter(book => {

      return (
        (book.title || '').toLowerCase().includes(search) ||
        (book.author || '').toLowerCase().includes(search) ||
        (book.category || '').toLowerCase().includes(search) ||
        (book.isbn || '').toLowerCase().includes(search)
      );

    });
  }

  // ==========================================
  // FILTERED STUDENTS
  // ==========================================

  get filteredStudents(): LibraryStudent[] {

    const search = this.searchText
      .trim()
      .toLowerCase();

    if (!search) {
      return this.students;
    }

    return this.students.filter(student => {

      return (
        (student.studentName || '').toLowerCase().includes(search) ||
        (student.mobileNumber || '').toLowerCase().includes(search) ||
        (student.email || '').toLowerCase().includes(search) ||
        (student.department || '').toLowerCase().includes(search) ||
        (student.studentClass || '').toLowerCase().includes(search)
      );

    });
  }

  // ==========================================
  // FILTERED BOOK REQUESTS
  // ==========================================

  get filteredRequests(): BookRequest[] {

    const search = this.searchText
      .trim()
      .toLowerCase();

    if (!search) {
      return this.requests;
    }

    return this.requests.filter(request => {

      return (
        (request.studentName || '').toLowerCase().includes(search) ||
        (request.bookTitle || '').toLowerCase().includes(search) ||
        (request.mobileNumber || '').toLowerCase().includes(search) ||
        (request.status || '').toLowerCase().includes(search)
      );

    });
  }

  // ==========================================
  // FILTERED ISSUED BOOKS
  // ==========================================

  get filteredIssuedBooks(): IssuedBook[] {

    const search = this.searchText
      .trim()
      .toLowerCase();

    if (!search) {
      return this.issuedBooks;
    }

    return this.issuedBooks.filter(book => {

      return (
        (book.studentName || '').toLowerCase().includes(search) ||
        (book.bookTitle || '').toLowerCase().includes(search) ||
        (book.mobileNumber || '').toLowerCase().includes(search) ||
        (book.status || '').toLowerCase().includes(search)
      );

    });
  }

  // ==========================================
  // ADD BOOK FORM
  // ==========================================

  openAddBook(): void {

    this.editingBookId = null;

    this.newBook = {
      ...this.emptyBook
    };

    this.showBookForm = true;

    this.importReport = null;
  }

  // ==========================================
  // EDIT BOOK
  // ==========================================

  editBook(book: LibraryBook): void {

    this.editingBookId = book.id;

    this.newBook = {
      title: book.title || '',
      author: book.author || '',
      category: book.category || '',
      isbn: book.isbn || '',
      totalCopies: Number(book.totalCopies || 0),
      availableCopies: Number(book.availableCopies || 0),
      cover: book.cover || '📚'
    };

    this.showBookForm = true;

    this.importReport = null;
  }

  // ==========================================
  // CLOSE BOOK FORM
  // ==========================================

  closeBookForm(): void {

    this.showBookForm = false;

    this.editingBookId = null;

    this.newBook = {
      ...this.emptyBook
    };
  }

  // ==========================================
  // SAVE BOOK
  // ==========================================

  saveBook(): void {

    if (this.savingBook) {
      return;
    }

    const title = this.newBook.title.trim();

    const author = this.newBook.author.trim();

    const category = this.newBook.category.trim();

    const isbn = this.newBook.isbn.trim();

    const totalCopies = Number(
      this.newBook.totalCopies
    );

    const availableCopies = Number(
      this.newBook.availableCopies
    );

    if (!title || !author || !category || !isbn) {

      this.showMessage(
        'Please fill in all required book details.',
        'error'
      );

      return;
    }

    if (
      !Number.isInteger(totalCopies) ||
      !Number.isInteger(availableCopies) ||
      totalCopies < 0 ||
      availableCopies < 0 ||
      availableCopies > totalCopies
    ) {

      this.showMessage(
        'Please enter valid book copy quantities.',
        'error'
      );

      return;
    }

    const payload: NewBook = {
      title,
      author,
      category,
      isbn,
      totalCopies,
      availableCopies,
      cover: this.newBook.cover || '📚'
    };

    this.savingBook = true;

    const request = this.editingBookId !== null
      ? this.bookApi.updateBook(
          this.editingBookId,
          payload
        )
      : this.bookApi.addBook(payload);

    request
      .pipe(
        timeout(15000),
        finalize(() => {
          this.savingBook = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: book => {

          if (this.editingBookId !== null) {

            const index = this.books.findIndex(
              item => item.id === book.id
            );

            if (index >= 0) {
              this.books[index] = book;
            }

            this.showMessage(
              'Book updated successfully.'
            );

          } else {

            this.books.unshift(book);

            this.showMessage(
              'Book added successfully.'
            );
          }

          this.closeBookForm();

          this.refreshBooks();
        },

        error: error => {

          console.error('Book save failed:', error);

          this.showMessage(
            error?.error?.message ||
            'Unable to save book. Please try again.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // DELETE BOOK
  // ==========================================

  deleteBook(id: number): void {

    if (!confirm('Are you sure you want to delete this book?')) {
      return;
    }

    this.bookApi.deleteBook(id)
      .pipe(timeout(15000))
      .subscribe({

        next: () => {

          this.books = this.books.filter(
            book => book.id !== id
          );

          this.showMessage(
            'Book deleted successfully.'
          );

          this.refreshBooks();
        },

        error: error => {

          console.error('Book deletion failed:', error);

          this.showMessage(
            error?.error?.message ||
            'Unable to delete book.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // ADD STUDENT FORM
  // ==========================================

  openAddStudent(): void {

    this.editingStudentId = null;

    this.newStudent = {
      ...this.emptyStudent
    };

    this.showStudentForm = true;

    this.studentImportReport = null;
  }

  // ==========================================
  // EDIT STUDENT
  // ==========================================

  editStudent(student: LibraryStudent): void {

    this.editingStudentId = student.id;

    this.newStudent = {
      studentName: student.studentName || '',
      mobileNumber: student.mobileNumber || '',
      email: student.email || '',
      department: student.department || '',
      studentClass: student.studentClass || ''
    };

    this.showStudentForm = true;

    this.studentImportReport = null;
  }

  // ==========================================
  // CLOSE STUDENT FORM
  // ==========================================

  closeStudentForm(): void {

    this.showStudentForm = false;

    this.editingStudentId = null;

    this.newStudent = {
      ...this.emptyStudent
    };
  }

  // ==========================================
  // SAVE STUDENT
  // ==========================================

  saveStudent(): void {

    if (this.savingStudent) {
      return;
    }

    const studentName =
      this.newStudent.studentName.trim();

    const mobileNumber =
      this.newStudent.mobileNumber.trim();

    const email =
      this.newStudent.email.trim();

    const department =
      this.newStudent.department.trim();

    const studentClass =
      this.newStudent.studentClass.trim();

    if (
      !studentName ||
      !mobileNumber ||
      !department ||
      !studentClass
    ) {

      this.showMessage(
        'Please fill in all required student details.',
        'error'
      );

      return;
    }

    if (!/^\d{10}$/.test(mobileNumber)) {

      this.showMessage(
        'Please enter a valid 10-digit mobile number.',
        'error'
      );

      return;
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {

      this.showMessage(
        'Please enter a valid email address.',
        'error'
      );

      return;
    }

    const payload: NewStudent = {
      studentName,
      mobileNumber,
      email,
      department,
      studentClass
    };

    this.savingStudent = true;

    const request = this.editingStudentId !== null
      ? this.studentApi.updateStudent(
          this.editingStudentId,
          payload
        )
      : this.studentApi.addStudent(payload);

    request
      .pipe(
        timeout(15000),
        finalize(() => {
          this.savingStudent = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: student => {

          if (this.editingStudentId !== null) {

            const index = this.students.findIndex(
              item => item.id === student.id
            );

            if (index >= 0) {
              this.students[index] = student;
            }

            this.showMessage(
              'Student details updated successfully.'
            );

          } else {

            this.students.unshift(student);

            this.showMessage(
              'Student added successfully.'
            );
          }

          this.closeStudentForm();

          this.refreshStudents();
        },

        error: error => {

          console.error('Student save failed:', error);

          this.showMessage(
            error?.error?.message ||
            'Unable to save student details.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // DELETE STUDENT
  // ==========================================

  deleteStudent(id: number): void {

    if (!confirm('Are you sure you want to delete this student?')) {
      return;
    }

    this.studentApi.deleteStudent(id)
      .pipe(timeout(15000))
      .subscribe({

        next: () => {

          this.students = this.students.filter(
            student => student.id !== id
          );

          this.showMessage(
            'Student deleted successfully.'
          );

          this.refreshStudents();
        },

        error: error => {

          console.error(
            'Student deletion failed:',
            error
          );

          this.showMessage(
            error?.error?.message ||
            'Unable to delete student.',
            'error'
          );
        }

      });
  }

  // ==========================================
// READ EXCEL FILE
// ==========================================

private async readExcel(file: File): Promise<unknown[][]> {
  const rows = await readXlsxFile(file);
  return rows;
}

  // ==========================================
  // GET EXCEL CELL VALUE
  // ==========================================

  private cell(
    row: unknown[],
    index: number
  ): string {

    if (index < 0 || index >= row.length) {
      return '';
    }

    const value = row[index];

    return value === null || value === undefined
      ? ''
      : String(value).trim();
  }

  // ==========================================
  // NORMALIZE EXCEL HEADER
  // ==========================================

  private normalizeHeader(value: unknown): string {

    return String(value || '')
      .trim()
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  // ==========================================
  // FIND EXCEL COLUMN
  // ==========================================

  private findExcelColumn(
    headers: unknown[],
    possibleNames: string[]
  ): number {

    const normalizedHeaders = headers.map(
      header => this.normalizeHeader(header)
    );

    for (const name of possibleNames) {

      const index = normalizedHeaders.indexOf(
        this.normalizeHeader(name)
      );

      if (index >= 0) {
        return index;
      }
    }

    return -1;
  }

  // ==========================================
  // PARSE EXCEL NUMBER
  // ==========================================

  private parseExcelNumber(
    value: unknown,
    fallback: number
  ): number {

    if (
      value === null ||
      value === undefined ||
      String(value).trim() === ''
    ) {
      return fallback;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed)
      ? parsed
      : fallback;
  }

  // ==========================================
  // IMPORT BOOKS FROM EXCEL
  // ==========================================

  async importBooksExcel(event: Event): Promise<void> {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.importReport = null;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {

      this.showMessage(
        'Please upload an Excel .xlsx file.',
        'error'
      );

      input.value = '';

      return;
    }

    if (file.size > 5 * 1024 * 1024) {

      this.showMessage(
        'Excel file size must not exceed 5 MB.',
        'error'
      );

      input.value = '';

      return;
    }

    if (this.importing) {
      input.value = '';
      return;
    }

    this.importing = true;

    const report: BookImportReport = {
      total: 0,
      added: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errors: []
    };

    try {

      const rows = await this.readExcel(file);

      if (rows.length < 2) {

        throw new Error(
          'The Excel file does not contain any book records.'
        );
      }

      const headers = rows[0];

      const titleIndex = this.findExcelColumn(
        headers,
        ['title', 'book title', 'book name']
      );

      const authorIndex = this.findExcelColumn(
        headers,
        ['author', 'author name']
      );

      const categoryIndex = this.findExcelColumn(
        headers,
        ['category', 'subject']
      );

      const isbnIndex = this.findExcelColumn(
        headers,
        ['isbn', 'isbn number']
      );

      const totalIndex = this.findExcelColumn(
        headers,
        ['total copies', 'totalcopies', 'quantity']
      );

      const availableIndex = this.findExcelColumn(
        headers,
        ['available copies', 'availablecopies', 'available']
      );

      if (titleIndex < 0) {

        throw new Error(
          'Book Title column is missing in the Excel file.'
        );
      }

      const existingBooks = await firstValueFrom(
        this.bookApi.getBooks().pipe(timeout(15000))
      );

      const processedIsbns = new Set<string>();

      report.total = rows.length - 1;

      for (let index = 1; index < rows.length; index++) {

        const row = rows[index];

        const excelRow = index + 1;

        const title = this.cell(row, titleIndex);

        const author = this.cell(row, authorIndex);

        const category = this.cell(row, categoryIndex);

        const isbn = this.cell(row, isbnIndex);

        const totalCopies = this.parseExcelNumber(
          totalIndex >= 0 ? row[totalIndex] : '',
          0
        );

        const availableCopies = this.parseExcelNumber(
          availableIndex >= 0
            ? row[availableIndex]
            : '',
          totalCopies
        );

        try {

          if (!title) {

            report.skipped++;

            report.errors.push({
              row: excelRow,
              title: '',
              reason: 'Book title is required.'
            });

            continue;
          }

          if (
            !Number.isInteger(totalCopies) ||
            !Number.isInteger(availableCopies) ||
            totalCopies < 0 ||
            availableCopies < 0 ||
            availableCopies > totalCopies
          ) {

            throw new Error(
              'Invalid total or available copy quantity.'
            );
          }

          if (isbn && processedIsbns.has(isbn)) {

            report.skipped++;

            report.errors.push({
              row: excelRow,
              title,
              reason: 'Duplicate ISBN in the Excel file.'
            });

            continue;
          }

          if (isbn) {
            processedIsbns.add(isbn);
          }

          const payload: NewBook = {
            title,
            author,
            category,
            isbn,
            totalCopies,
            availableCopies,
            cover: '📚'
          };

          const existingBook = existingBooks.find(book => {

            if (isbn && book.isbn) {
              return book.isbn.trim() === isbn;
            }

            return (
              book.title.trim().toLowerCase() ===
                title.toLowerCase() &&
              (book.author || '').trim().toLowerCase() ===
                author.toLowerCase()
            );

          });

          if (existingBook) {

            await firstValueFrom(
              this.bookApi.updateBook(
                existingBook.id,
                payload
              ).pipe(timeout(15000))
            );

            report.updated++;

          } else {

            await firstValueFrom(
              this.bookApi.addBook(payload)
                .pipe(timeout(15000))
            );

            report.added++;
          }

        } catch (error: any) {

          console.error(
            `Failed to import Excel row ${excelRow}:`,
            error
          );

          report.failed++;

          report.errors.push({
            row: excelRow,
            title,
            reason:
              error?.error?.message ||
              error?.message ||
              'Unable to import this book.'
          });
        }
      }

      this.importReport = report;

      this.showMessage(
        `Book import completed. Added: ${report.added}, Updated: ${report.updated}, Skipped: ${report.skipped}, Failed: ${report.failed}.`
      );

      this.refreshBooks();

    } catch (error: any) {

      console.error('Book Excel import failed:', error);

      this.showMessage(
        error?.message ||
        'Unable to import books from Excel.',
        'error'
      );

    } finally {

      this.importing = false;

      input.value = '';

      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // IMPORT STUDENTS FROM EXCEL
  // ==========================================

  async importStudentsExcel(event: Event): Promise<void> {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.studentImportReport = null;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {

      this.showMessage(
        'Please upload an Excel .xlsx file.',
        'error'
      );

      input.value = '';

      return;
    }

    if (file.size > 5 * 1024 * 1024) {

      this.showMessage(
        'Excel file size must not exceed 5 MB.',
        'error'
      );

      input.value = '';

      return;
    }

    if (this.importing) {
      input.value = '';
      return;
    }

    this.importing = true;

    const report: StudentImportReport = {
      total: 0,
      added: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errors: []
    };

    try {

      const rows = await this.readExcel(file);

      if (rows.length < 2) {

        throw new Error(
          'The Excel file does not contain student records.'
        );
      }

      const headers = rows[0];

      const nameIndex = this.findExcelColumn(
        headers,
        ['student name', 'studentName', 'name']
      );

      const mobileIndex = this.findExcelColumn(
        headers,
        ['mobile number', 'mobileNumber', 'mobile', 'phone']
      );

      const emailIndex = this.findExcelColumn(
        headers,
        ['email', 'email address']
      );

      const departmentIndex = this.findExcelColumn(
        headers,
        ['department', 'branch']
      );

      const classIndex = this.findExcelColumn(
        headers,
        ['class', 'student class', 'year']
      );

      if (nameIndex < 0 || mobileIndex < 0) {

        throw new Error(
          'Student Name and Mobile Number columns are required.'
        );
      }

      report.total = rows.length - 1;

      const studentsToImport: Partial<NewStudent>[] = [];

      const processedMobiles = new Set<string>();

      for (let index = 1; index < rows.length; index++) {

        const row = rows[index];

        const excelRow = index + 1;

        const studentName = this.cell(row, nameIndex);

        const mobileNumber = this.cell(row, mobileIndex);

        const email = this.cell(row, emailIndex);

        const department = this.cell(
          row,
          departmentIndex
        );

        const studentClass = this.cell(
          row,
          classIndex
        );

        if (!studentName) {

          report.skipped++;

          report.errors.push({
            row: excelRow,
            message: 'Student name is required.'
          });

          continue;
        }

        if (!/^\d{10}$/.test(mobileNumber)) {

          report.skipped++;

          report.errors.push({
            row: excelRow,
            message: 'Invalid 10-digit mobile number.'
          });

          continue;
        }

        if (
          email &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {

          report.skipped++;

          report.errors.push({
            row: excelRow,
            message: 'Invalid email address.'
          });

          continue;
        }

        if (processedMobiles.has(mobileNumber)) {

          report.skipped++;

          report.errors.push({
            row: excelRow,
            message: 'Duplicate mobile number in Excel file.'
          });

          continue;
        }

        processedMobiles.add(mobileNumber);

        studentsToImport.push({
          studentName,
          mobileNumber,
          email,
          department,
          studentClass
        });
      }

      if (studentsToImport.length > 0) {

        const response = await firstValueFrom(
          this.studentApi.importStudents(
            studentsToImport
          ).pipe(timeout(60000))
        );

        const result = response.results;

        report.added = result.added;

        report.updated = result.updated;

        report.failed = result.failed;

        report.skipped += result.skipped;

        report.errors.push(
          ...result.errors.map(error => ({
            row: error.row,
            message: error.message
          }))
        );
      }

      this.studentImportReport = report;

      this.showMessage(
        `Student import completed. Added: ${report.added}, Updated: ${report.updated}, Skipped: ${report.skipped}, Failed: ${report.failed}.`
      );

      this.refreshStudents();

    } catch (error: any) {

      console.error(
        'Student Excel import failed:',
        error
      );

      this.showMessage(
        error?.error?.message ||
        error?.message ||
        'Unable to import students from Excel.',
        'error'
      );

    } finally {

      this.importing = false;

      input.value = '';

      this.cdr.detectChanges();
    }
  }

  // ==========================================
  // APPROVE BOOK REQUEST
  // ==========================================

  approveRequest(id: number): void {

    this.bookApi.approveBookRequest(id)
      .pipe(timeout(15000))
      .subscribe({

        next: response => {

          this.unreadRequestIds =
            this.unreadRequestIds.filter(
              requestId => requestId !== id
            );

          this.saveUnreadRequestNotifications();

          if (this.latestRequestPopup?.id === id) {
            this.latestRequestPopup = null;
          }

          this.showMessage(
            response?.message ||
            'Book request approved successfully.'
          );

          this.refreshBooks();

          this.refreshRequests(false);
        },

        error: error => {

          console.error(
            'Book request approval failed:',
            error
          );

          this.showMessage(
            error?.error?.message ||
            'Unable to approve book request.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // REJECT BOOK REQUEST
  // ==========================================

  rejectRequest(id: number): void {

    this.bookApi.rejectBookRequest(id)
      .pipe(timeout(15000))
      .subscribe({

        next: response => {

          this.unreadRequestIds =
            this.unreadRequestIds.filter(
              requestId => requestId !== id
            );

          this.saveUnreadRequestNotifications();

          if (this.latestRequestPopup?.id === id) {
            this.latestRequestPopup = null;
          }

          this.showMessage(
            response?.message ||
            'Book request rejected successfully.'
          );

          this.refreshRequests(false);
        },

        error: error => {

          console.error(
            'Book request rejection failed:',
            error
          );

          this.showMessage(
            error?.error?.message ||
            'Unable to reject book request.',
            'error'
          );
        }

      });
  }

  // ==========================================
  // APPROVE BOOK RETURN
  // ==========================================

  // ==========================================
// APPROVE BOOK RETURN
// ==========================================

approveReturn(id: number): void {

  this.bookApi.approveBookReturn(id)
    .pipe(timeout(15000))
    .subscribe({

      next: response => {

        this.showMessage(
          'Book return approved successfully.'
        );

        // Refresh available book quantities
        this.refreshBooks();

        // Refresh issued and return-requested books
        this.refreshIssuedBooksForBadges();

      },

      error: error => {

        console.error(
          'Book return approval failed:',
          error
        );

        this.showMessage(
          error?.error?.message ||
          'Unable to approve book return.',
          'error'
        );
      }

    });
}

  // ==========================================
  // LOGOUT
  // ==========================================

  logout(): void {

    this.authService.librarianLogout();

    this.router.navigate([
      '/librarian/login'
    ]);
  }

  // ==========================================
  // DISPLAY MESSAGE
  // ==========================================

  showMessage(
    message: string,
    type: 'success' | 'error' = 'success'
  ): void {

    this.message = message;

    this.messageType = type;

    this.cdr.detectChanges();
  }
getSidebarNotificationCount(item: string): number {
  if (item === 'Book Requests') {
    return this.unreadRequestIds.length;
  }

  if (item === 'Return Books') {
    return this.unreadReturnRequestIds.length;
  }

  return 0;
}
}
