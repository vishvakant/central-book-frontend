
import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import readXlsxFile from 'read-excel-file/browser';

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

import { BookApiService } from '../../core/services/book-api.service';
import { StudentApiService } from '../../core/services/student-api.service';

import {
  AuthService,
  PendingFaceRegistration
} from '../../core/services/auth.service';

// ======================================
// IMPORT REPORT INTERFACES
// ======================================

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

// ======================================
// COMPONENT
// ======================================

@Component({
  selector: 'app-librarian-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './librarian-dashboard.html',
  styleUrl: './librarian-dashboard.css'
})
export class LibrarianDashboard implements OnInit, OnDestroy {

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

  // ======================================
  // FACE REGISTRATION APPROVAL STATE
  // ======================================

  pendingFaceRegistrations: PendingFaceRegistration[] = [];

  loadingFaceRegistrations = false;

  processingFaceRegistrationId: number | null = null;

  // ======================================
  // IMPORT REPORTS
  // ======================================

  importReport: BookImportReport | null = null;

  studentImportReport: StudentImportReport | null = null;

  // ======================================
  // SIDEBAR MENU
  // ======================================

  menuItems = [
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

  // ======================================
  // LIBRARY DATA
  // ======================================

  books: LibraryBook[] = [];

  students: LibraryStudent[] = [];

  requests: BookRequest[] = [];

  issuedBooks: IssuedBook[] = [];

  history: IssuedBook[] = [];

  notifications: LibraryNotification[] = [];

  // ======================================
  // BOOK REQUEST NOTIFICATIONS
  // ======================================

  showNotificationPanel = false;

  latestRequestPopup: BookRequest | null = null;

  unreadRequestIds: number[] = [];

  private knownRequestIds = new Set<number>();

  private requestPollTimer: ReturnType<typeof setInterval> | null = null;

  private readonly UNREAD_REQUESTS_KEY =
    'central_library_librarian_unread_requests';

  private readonly REQUEST_POLL_INTERVAL = 2000;

  // ======================================
  // FORM STATES
  // ======================================

  showBookForm = false;
  showStudentForm = false;

  editingBookId: number | null = null;
  editingStudentId: number | null = null;

  // ======================================
  // EMPTY BOOK FORM
  // ======================================

  emptyBook: NewBook = {
    title: '',
    author: '',
    category: '',
    isbn: '',
    totalCopies: 1,
    availableCopies: 1,
    cover: '📚'
  };

  // ======================================
  // EMPTY STUDENT FORM
  // ======================================

  emptyStudent: NewStudent = {
    studentName: '',
    mobileNumber: '',
    email: '',
    department: '',
    studentClass: ''
  };

  newBook: NewBook = { ...this.emptyBook };

  newStudent: NewStudent = { ...this.emptyStudent };

  // ======================================
  // CONSTRUCTOR
  // ======================================

  constructor(
    private libraryService: LibraryDemoService,
    private bookApi: BookApiService,
    private studentApi: StudentApiService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  // ======================================
  // INITIALIZATION
  // ======================================

  ngOnInit(): void {

    // Load all library data.
    this.refreshAll();

    // Load previously saved unread notifications.
    this.loadUnreadRequestNotifications();

    // Register existing request IDs.
    // This prevents existing requests from being
    // detected as newly submitted requests.
    this.requests.forEach(request => {

      const requestId = Number(request.id);

      if (Number.isFinite(requestId)) {
        this.knownRequestIds.add(requestId);
      }

    });

    // Find all existing pending requests.
    const pendingRequests = this.requests.filter(
      request => request.status === 'Pending'
    );

    // Add existing pending requests to unread notifications.
    pendingRequests.forEach(request => {

      const requestId = Number(request.id);

      if (
        Number.isFinite(requestId) &&
        !this.unreadRequestIds.includes(requestId)
      ) {

        this.unreadRequestIds.push(requestId);

      }

    });

    // Show the latest pending request immediately.
    if (pendingRequests.length > 0) {

      this.latestRequestPopup =
        pendingRequests[pendingRequests.length - 1];

      this.showNotificationPanel = false;

    }

    // Save notification data.
    this.saveUnreadRequestNotifications();

    this.cdr.detectChanges();

    // Start automatic request checking.
    this.requestPollTimer = setInterval(() => {

      this.checkForNewBookRequests();

    }, this.REQUEST_POLL_INTERVAL);

  }

  // ======================================
  // DESTROY
  // ======================================

  ngOnDestroy(): void {

    if (this.requestPollTimer !== null) {

      clearInterval(this.requestPollTimer);

      this.requestPollTimer = null;

    }

  }

  // ======================================
  // REFRESH ALL DATA
  // ======================================

  refreshAll(): void {

    this.refreshBooks();

    this.refreshStudents();

    this.requests = this.libraryService.getRequests();

    this.issuedBooks = this.libraryService.getIssuedBooks();

    this.history = this.libraryService.getHistory();

    this.notifications = this.libraryService.getNotifications();

  }

  // ======================================
  // REFRESH STUDENTS
  // ======================================

  refreshStudents(): void {

    this.loadingStudents = true;

    this.studentApi.getStudents().subscribe({

      next: students => {

        this.students = students;

        this.loadingStudents = false;

        this.cdr.detectChanges();

      },

      error: error => {

        console.error('Get students error:', error);

        this.loadingStudents = false;

        this.showMessage(
          error.error?.message ||
          'Unable to load students from database. Please login again if your session expired.',
          'error'
        );

        this.cdr.detectChanges();

      }

    });

  }

  // ======================================
  // REFRESH BOOKS
  // ======================================

  refreshBooks(): void {

    this.loadingBooks = true;

    this.bookApi.getBooks().subscribe({

      next: books => {

        this.books = books;

        this.loadingBooks = false;

        this.cdr.detectChanges();

      },

      error: error => {

        console.error('Get books error:', error);

        this.loadingBooks = false;

        this.showMessage(
          error.error?.message ||
          'Unable to load books from database. Please login again if your session expired.',
          'error'
        );

        this.cdr.detectChanges();

      }

    });

  }

  // ======================================
  // REFRESH REQUESTS
  // ======================================

  refreshRequests(): void {

    this.requests = this.libraryService.getRequests();

    this.issuedBooks = this.libraryService.getIssuedBooks();

    this.history = this.libraryService.getHistory();

    this.notifications = this.libraryService.getNotifications();

  }

  // ======================================
  // NOTIFICATION STORAGE
  // ======================================

  private loadUnreadRequestNotifications(): void {

    try {

      const saved = localStorage.getItem(
        this.UNREAD_REQUESTS_KEY
      );

      if (saved) {

        const parsed = JSON.parse(saved);

        if (Array.isArray(parsed)) {

          this.unreadRequestIds = parsed
            .map(Number)
            .filter(id => Number.isFinite(id));

        }

      }

    } catch (error) {

      console.error('Unread notification loading error:', error);

      this.unreadRequestIds = [];

    }

  }

  private saveUnreadRequestNotifications(): void {

    try {

      localStorage.setItem(
        this.UNREAD_REQUESTS_KEY,
        JSON.stringify(this.unreadRequestIds)
      );

    } catch (error) {

      console.error('Unread notification saving error:', error);

    }

  }

  get unreadRequestCount(): number {

    return this.unreadRequestIds.length;

  }

  // ======================================
  // CHECK NEW BOOK REQUESTS
  // ======================================

  private checkForNewBookRequests(): void {

    try {

      const latestRequests = this.libraryService.getRequests();

      if (!Array.isArray(latestRequests)) {
        return;
      }

      const newRequests = latestRequests.filter(request => {

        const requestId = Number(request.id);

        return (
          Number.isFinite(requestId) &&
          !this.knownRequestIds.has(requestId)
        );

      });

      // Remember all detected request IDs.
      latestRequests.forEach(request => {

        const requestId = Number(request.id);

        if (Number.isFinite(requestId)) {
          this.knownRequestIds.add(requestId);
        }

      });

      if (newRequests.length > 0) {

        newRequests.forEach(request => {

          const requestId = Number(request.id);

          if (!this.unreadRequestIds.includes(requestId)) {

            this.unreadRequestIds.push(requestId);

          }

        });

        // Show the latest newly received request.
        this.latestRequestPopup =
          newRequests[newRequests.length - 1];

        this.showNotificationPanel = false;

        // Save unread notification IDs.
        this.saveUnreadRequestNotifications();

        // Refresh library data.
        this.requests = latestRequests;

        this.issuedBooks = this.libraryService.getIssuedBooks();

        this.history = this.libraryService.getHistory();

        this.notifications = this.libraryService.getNotifications();

        this.cdr.detectChanges();

      }

    } catch (error) {

      console.error('Book request polling error:', error);

    }

  }

  // ======================================
  // TOGGLE NOTIFICATION PANEL
  // ======================================

  toggleNotificationPanel(): void {

    this.showNotificationPanel = !this.showNotificationPanel;

    if (this.showNotificationPanel) {

      this.refreshRequests();

      this.latestRequestPopup = null;

    }

  }

  // ======================================
  // CLOSE POPUP
  // ======================================

  closeRequestPopup(): void {

    this.latestRequestPopup = null;

  }

  // ======================================
  // OPEN BOOK REQUESTS
  // ======================================

  openBookRequests(): void {

    this.latestRequestPopup = null;

    this.showNotificationPanel = false;

    this.unreadRequestIds = [];

    this.saveUnreadRequestNotifications();

    this.selectPage('Book Requests');

  }

  // ======================================
  // MARK NOTIFICATIONS READ
  // ======================================

  markNotificationsRead(): void {

    this.unreadRequestIds = [];

    this.saveUnreadRequestNotifications();

    this.latestRequestPopup = null;

  }

  // ======================================
  // DASHBOARD STATISTICS
  // ======================================

  get totalBookTitles(): number {

    return this.books.length;

  }

  get totalAvailableCopies(): number {

    return this.books.reduce(
      (total, book) => total + Number(book.availableCopies || 0),
      0
    );

  }

  get totalBookCopies(): number {

    return this.books.reduce(
      (total, book) => total + Number(book.totalCopies || 0),
      0
    );

  }

  get totalIssuedBooks(): number {

    return this.issuedBooks.filter(item =>
      ['Issued', 'Overdue', 'Return Requested'].includes(item.status)
    ).length;

  }

  get returnRequests(): IssuedBook[] {

    return this.issuedBooks.filter(
      item => item.status === 'Return Requested'
    );

  }

  get overdueBooks(): IssuedBook[] {

    return this.issuedBooks.filter(
      item =>
        item.status !== 'Returned' &&
        this.daysLeft(item.returnDate) < 0
    );

  }

  get dueSoonBooks(): IssuedBook[] {

    return this.issuedBooks.filter(item => {

      const days = this.daysLeft(item.returnDate);

      return (
        item.status !== 'Returned' &&
        days >= 0 &&
        days <= 10
      );

    });

  }

  get dueSoonCount(): number {

    return this.dueSoonBooks.length;

  }

  get stats() {

    return [

      {
        title: 'Total Book Copies',
        value: this.totalBookCopies,
        icon: '📚'
      },

      {
        title: 'Registered Students',
        value: this.students.length,
        icon: '🎓'
      },

      {
        title: 'Books Issued',
        value: this.totalIssuedBooks,
        icon: '📤'
      },

      {
        title: 'Overdue Books',
        value: this.overdueBooks.length,
        icon: '⚠️'
      }

    ];

  }

  // ======================================
  // NAVIGATION
  // ======================================

  selectPage(page: string): void {

    this.activePage = page;

    this.searchText = '';

    this.showBookForm = false;

    this.showStudentForm = false;

    if (page === 'Face Registration Approvals') {

      this.loadPendingFaceRegistrations();

    } else if (page === 'Book Requests') {

      this.refreshRequests();

    } else if (
      page === 'Manage Books' ||
      page === 'Dashboard' ||
      page === 'Reports'
    ) {

      this.refreshBooks();

      this.refreshRequests();

    } else {

      this.refreshAll();

    }

    this.cdr.detectChanges();

  }

  backToDashboard(): void {

    this.selectPage('Dashboard');

  }

  logout(): void {

    if (this.requestPollTimer !== null) {

      clearInterval(this.requestPollTimer);

      this.requestPollTimer = null;

    }

    this.authService.logout();

    this.router.navigate(['/librarian/login']);

  }

  // ======================================
  // COMMON MESSAGE
  // ======================================

  showMessage(
    text: string,
    type: 'success' | 'error' = 'success'
  ): void {

    this.message = text;

    this.messageType = type;

  }

  // ======================================
  // FACE REGISTRATION APPROVALS
  // ======================================

  loadPendingFaceRegistrations(): void {

    if (this.loadingFaceRegistrations) {

      console.log('Face registration request is already running.');

      return;

    }

    this.loadingFaceRegistrations = true;

    this.pendingFaceRegistrations = [];

    this.cdr.detectChanges();

    console.log('Loading pending face registrations...');

    this.authService
      .getPendingFaceRegistrations()
      .pipe(

        timeout(15000),

        finalize(() => {

          this.loadingFaceRegistrations = false;

          console.log('Pending registrations loading finished.');

          this.cdr.detectChanges();

        })

      )
      .subscribe({

        next: response => {

          console.log(
            'Pending face registrations API response:',
            response
          );

          this.pendingFaceRegistrations =
            Array.isArray(response?.students)
              ? response.students
              : [];

          console.log(
            'Pending face registrations count:',
            this.pendingFaceRegistrations.length
          );

          if (response?.success === false) {

            this.showMessage(
              'Unable to retrieve pending registrations.',
              'error'
            );

          } else if (this.pendingFaceRegistrations.length === 0) {

            this.showMessage(
              'No pending face registrations available.'
            );

          } else {

            this.showMessage(
              `${this.pendingFaceRegistrations.length} pending face registration(s) found.`
            );

          }

          this.cdr.detectChanges();

        },

        error: error => {

          console.error(
            'Pending face registrations API error:',
            error
          );

          this.pendingFaceRegistrations = [];

          let errorMessage =
            'Unable to load pending face registrations. Please try again.';

          if (
            error.name === 'TimeoutError' ||
            error.name === 'TimeoutErrorImpl'
          ) {

            errorMessage =
              'The pending registrations request timed out. Please refresh and try again.';

          } else if (error.status === 401) {

            errorMessage =
              'Your librarian session has expired. Please login again.';

          } else if (error.status === 403) {

            errorMessage =
              'You are not authorized to view pending face registrations.';

          } else if (error.error?.message) {

            errorMessage = error.error.message;

          }

          this.showMessage(errorMessage, 'error');

          this.cdr.detectChanges();

        }

      });

  }

  // ======================================
  // APPROVE FACE REGISTRATION
  // ======================================

  approveFaceRegistration(studentId: number): void {

    if (this.processingFaceRegistrationId !== null) {
      return;
    }

    if (!confirm(
      'Are you sure you want to approve this student face registration?'
    )) {
      return;
    }

    this.processingFaceRegistrationId = studentId;

    this.cdr.detectChanges();

    this.authService
      .approveFaceRegistration(studentId)
      .pipe(

        timeout(15000),

        finalize(() => {

          this.processingFaceRegistrationId = null;

          this.cdr.detectChanges();

        })

      )
      .subscribe({

        next: response => {

          this.showMessage(
            response.message ||
            'Student face registration approved successfully.'
          );

          this.loadPendingFaceRegistrations();

        },

        error: error => {

          console.error('Approve face registration error:', error);

          this.showMessage(
            error.error?.message ||
            'Unable to approve face registration. Please try again.',
            'error'
          );

          this.cdr.detectChanges();

        }

      });

  }

  // ======================================
  // REJECT FACE REGISTRATION
  // ======================================

  rejectFaceRegistration(studentId: number): void {

    if (this.processingFaceRegistrationId !== null) {
      return;
    }

    if (!confirm(
      'Are you sure you want to reject this student face registration?'
    )) {
      return;
    }

    this.processingFaceRegistrationId = studentId;

    this.cdr.detectChanges();

    this.authService
      .rejectFaceRegistration(studentId)
      .pipe(

        timeout(15000),

        finalize(() => {

          this.processingFaceRegistrationId = null;

          this.cdr.detectChanges();

        })

      )
      .subscribe({

        next: response => {

          this.showMessage(
            response.message ||
            'Student face registration rejected.'
          );

          this.loadPendingFaceRegistrations();

        },

        error: error => {

          console.error('Reject face registration error:', error);

          this.showMessage(
            error.error?.message ||
            'Unable to reject face registration. Please try again.',
            'error'
          );

          this.cdr.detectChanges();

        }

      });

  }

  // ======================================
  // DATE CALCULATION
  // ======================================

  daysLeft(returnDate: string): number {

    if (!returnDate) return 0;

    const today = new Date();

    today.setHours(0, 0, 0, 0);

    const dueDate = new Date(returnDate);

    dueDate.setHours(0, 0, 0, 0);

    if (Number.isNaN(dueDate.getTime())) return 0;

    return Math.ceil(
      (dueDate.getTime() - today.getTime()) /
      (1000 * 60 * 60 * 24)
    );

  }

  // ======================================
  // SEARCH BOOKS
  // ======================================

  get filteredBooks(): LibraryBook[] {

    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.books;

    return this.books.filter(book =>
      [
        book.title,
        book.author,
        book.category,
        book.isbn
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );

  }

  // ======================================
  // SEARCH STUDENTS
  // ======================================

  get filteredStudents(): LibraryStudent[] {

    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.students;

    return this.students.filter(student =>
      [
        student.studentName,
        student.mobileNumber,
        student.email,
        student.department,
        student.studentClass
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );

  }

  // ======================================
  // SEARCH BOOK REQUESTS
  // ======================================

  get filteredRequests(): BookRequest[] {

    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.requests;

    return this.requests.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.requestDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );

  }

  // ======================================
  // SEARCH ISSUED BOOKS
  // ======================================

  get filteredIssuedBooks(): IssuedBook[] {

    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.issuedBooks;

    return this.issuedBooks.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.issueDate,
        item.returnDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );

  }

  // ======================================
  // BOOK MANAGEMENT
  // ======================================

  openAddBook(): void {

    this.editingBookId = null;

    this.newBook = { ...this.emptyBook };

    this.showBookForm = true;

  }

  editBook(book: LibraryBook): void {

    this.editingBookId = book.id;

    this.newBook = {

      title: book.title,

      author: book.author,

      category: book.category,

      isbn: book.isbn || '',

      totalCopies: book.totalCopies,

      availableCopies: book.availableCopies,

      cover: book.cover || '📚'

    };

    this.showBookForm = true;

  }

  saveBook(): void {

    if (this.savingBook) return;

    const title = this.newBook.title.trim();

    const author = this.newBook.author.trim();

    const category = this.newBook.category.trim();

    const isbn = this.newBook.isbn.trim();

    if (!title || !author || !category || !isbn) {

      this.showMessage(
        'Please enter book title, author, category and ISBN.',
        'error'
      );

      return;

    }

    const total = Number(this.newBook.totalCopies);

    const available = Number(this.newBook.availableCopies);

    if (
      !Number.isInteger(total) ||
      total < 1 ||
      !Number.isInteger(available) ||
      available < 0 ||
      available > total
    ) {

      this.showMessage(
        'Enter valid whole numbers for total and available copies. Available copies cannot exceed total copies.',
        'error'
      );

      return;

    }

    const bookData: NewBook = {

      ...this.newBook,

      title,

      author,

      category,

      isbn,

      totalCopies: total,

      availableCopies: available

    };

    this.savingBook = true;

    const request = this.editingBookId !== null
      ? this.bookApi.updateBook(this.editingBookId, bookData)
      : this.bookApi.addBook(bookData);

    request.subscribe({

      next: savedBook => {

        const isEditing = this.editingBookId !== null;

        if (isEditing) {

          this.books = this.books.map(book =>
            book.id === savedBook.id ? savedBook : book
          );

        } else {

          this.books = [savedBook, ...this.books];

        }

        this.showBookForm = false;

        this.editingBookId = null;

        this.newBook = { ...this.emptyBook };

        this.savingBook = false;

        this.showMessage(
          isEditing
            ? 'Book updated successfully in database.'
            : 'Book added successfully to database.'
        );

        this.refreshBooks();

      },

      error: error => {

        console.error('Save book error:', error);

        this.savingBook = false;

        this.showMessage(
          error.error?.message ||
          'Unable to save book. Please try again.',
          'error'
        );

      }

    });

  }

  deleteBook(id: number): void {

    if (!confirm('Are you sure you want to delete this book?')) {
      return;
    }

    this.bookApi.deleteBook(id).subscribe({

      next: () => {

        this.books = this.books.filter(book => book.id !== id);

        this.showMessage(
          'Book deleted successfully from database.'
        );

        this.refreshBooks();

      },

      error: error => {

        console.error('Delete book error:', error);

        this.showMessage(
          error.error?.message || 'Unable to delete book.',
          'error'
        );

      }

    });

  }

  // ======================================
  // STUDENT MANAGEMENT
  // ======================================

  openAddStudent(): void {

    this.editingStudentId = null;

    this.newStudent = { ...this.emptyStudent };

    this.showStudentForm = true;

  }

  editStudent(student: LibraryStudent): void {

    this.editingStudentId = student.id;

    this.newStudent = {

      studentName: student.studentName,

      mobileNumber: student.mobileNumber,

      email: student.email || '',

      department: student.department || '',

      studentClass: student.studentClass || ''

    };

    this.showStudentForm = true;

  }

  saveStudent(): void {

    if (this.savingStudent) return;

    const name = this.newStudent.studentName.trim();

    const mobile = this.newStudent.mobileNumber.trim();

    if (!name || !/^\d{10}$/.test(mobile)) {

      this.showMessage(
        'Enter student name and a valid 10-digit mobile number.',
        'error'
      );

      return;

    }

    const studentData: NewStudent = {

      studentName: name,

      mobileNumber: mobile,

      email: this.newStudent.email.trim(),

      department: this.newStudent.department.trim(),

      studentClass: this.newStudent.studentClass.trim()

    };

    const isEditing = this.editingStudentId !== null;

    this.savingStudent = true;

    const request = isEditing
      ? this.studentApi.updateStudent(this.editingStudentId!, studentData)
      : this.studentApi.addStudent(studentData);

    request.subscribe({

      next: () => {

        this.savingStudent = false;

        this.showStudentForm = false;

        this.editingStudentId = null;

        this.newStudent = { ...this.emptyStudent };

        this.showMessage(
          isEditing
            ? 'Student details updated successfully in database.'
            : 'Student added successfully to database.'
        );

        this.refreshStudents();

      },

      error: error => {

        console.error('Save student error:', error);

        this.savingStudent = false;

        this.showMessage(
          error.error?.message ||
          'Unable to save student. Please try again.',
          'error'
        );

      }

    });

  }

  deleteStudent(id: number): void {

    if (!confirm('Are you sure you want to delete this student?')) {
      return;
    }

    this.studentApi.deleteStudent(id).subscribe({

      next: () => {

        this.students = this.students.filter(
          student => student.id !== id
        );

        this.showMessage(
          'Student deleted successfully from database.'
        );

        this.refreshStudents();

      },

      error: error => {

        console.error('Delete student error:', error);

        this.showMessage(
          error.error?.message || 'Unable to delete student.',
          'error'
        );

      }

    });

  }

  // ======================================
  // EXCEL IMPORT HELPERS
  // ======================================

  private async readExcel(file: File): Promise<unknown[][]> {

    console.log('Reading Excel file:', file.name, file.size);

    const result: any = await readXlsxFile(file);

    console.log('Excel file reading completed.');

    let rows: unknown[][] = [];

    if (
      Array.isArray(result) &&
      result.length > 0 &&
      result[0] &&
      !Array.isArray(result[0]) &&
      Array.isArray(result[0].data)
    ) {

      rows = result[0].data;

    } else if (Array.isArray(result)) {

      rows = result as unknown[][];

    }

    console.log('Excel rows detected:', rows.length);

    return rows;

  }

  private cell(row: unknown[], index: number): string {

    if (index < 0) return '';

    const value = row[index];

    if (value === null || value === undefined) {
      return '';
    }

    return String(value).trim();

  }

  private normalizeHeader(value: unknown): string {

    return String(value ?? '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
      .trim()
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .replace(/[._]/g, ' ')
      .replace(/\s+/g, ' ');

  }

  private findExcelColumn(
    headers: string[],
    aliases: string[]
  ): number {

    const normalizedAliases = aliases.map(value =>
      this.normalizeHeader(value)
    );

    return headers.findIndex(header =>
      normalizedAliases.includes(header)
    );

  }

  // ======================================
  // BOOK EXCEL IMPORT
  // ======================================

  async importBooksExcel(event: Event): Promise<void> {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file || this.importing) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {

      this.showMessage(
        'Please select an .xlsx Excel file.',
        'error'
      );

      input.value = '';

      return;

    }

    if (file.size > 5 * 1024 * 1024) {

      this.showMessage(
        'Excel file must be smaller than 5 MB.',
        'error'
      );

      input.value = '';

      return;

    }

    this.importing = true;

    this.importReport = null;

    const report: BookImportReport = {

      total: 0,

      added: 0,

      updated: 0,

      skipped: 0,

      failed: 0,

      errors: []

    };

    try {

      this.showMessage('Reading book Excel file...');

      const rows = await this.readExcel(file);

      if (rows.length < 2) {

        this.showMessage(
          'Excel file has no book records.',
          'error'
        );

        return;

      }

      const headers = rows[0].map(value =>
        this.normalizeHeader(value)
      );

      console.log('Book Excel headers:', headers);

      const titleIndex = this.findExcelColumn(headers, [
        'title',
        'book title',
        'book name',
        'name'
      ]);

      const authorIndex = this.findExcelColumn(headers, [
        'author',
        'author name',
        'writer'
      ]);

      const categoryIndex = this.findExcelColumn(headers, [
        'category',
        'book category',
        'subject'
      ]);

      const isbnIndex = this.findExcelColumn(headers, [
        'isbn',
        'isbn number'
      ]);

      const totalIndex = this.findExcelColumn(headers, [
        'total copies',
        'total copy',
        'quantity',
        'copies'
      ]);

      const availableIndex = this.findExcelColumn(headers, [
        'available copies',
        'available copy'
      ]);

      if (titleIndex < 0) {

        this.showMessage(
          'Book Title column is compulsory. Please check your Excel header.',
          'error'
        );

        return;

      }

      const dataRows = rows
        .map((row, index) => ({
          row,
          excelRow: index + 1
        }))
        .slice(1)
        .filter(item =>
          item.row.some(value =>
            String(value ?? '').trim() !== ''
          )
        );

      report.total = dataRows.length;

      if (dataRows.length === 0) {

        this.showMessage(
          'No book records found below the header row.',
          'error'
        );

        return;

      }

      this.showMessage('Connecting to database...');

      this.books = await firstValueFrom(
        this.bookApi.getBooks().pipe(timeout(15000))
      );

      const uploadedIsbns = new Set<string>();

      for (let i = 0; i < dataRows.length; i++) {

        const item = dataRows[i];

        const row = item.row;

        const excelRow = item.excelRow;

        this.showMessage(
          `Importing book ${i + 1} of ${dataRows.length}...`
        );

        const title = this.cell(row, titleIndex);

        const author = this.cell(row, authorIndex);

        const category = this.cell(row, categoryIndex);

        const isbn = this.cell(row, isbnIndex);

        if (!title) {

          report.skipped++;

          report.errors.push({

            row: excelRow,

            title: '-',

            reason: 'Book title is missing.'

          });

          continue;

        }

        const totalValue = this.cell(row, totalIndex);

        const availableValue = this.cell(row, availableIndex);

        const total = totalValue === ''
          ? 0
          : Number(totalValue);

        const available = availableValue === ''
          ? total
          : Number(availableValue);

        if (
          !Number.isInteger(total) ||
          total < 0 ||
          !Number.isInteger(available) ||
          available < 0 ||
          available > total
        ) {

          report.skipped++;

          report.errors.push({

            row: excelRow,

            title,

            reason: 'Invalid Total Copies or Available Copies.'

          });

          continue;

        }

        if (isbn && uploadedIsbns.has(isbn)) {

          report.skipped++;

          report.errors.push({

            row: excelRow,

            title,

            reason: 'Duplicate ISBN found in this Excel file.'

          });

          continue;

        }

        if (isbn) {
          uploadedIsbns.add(isbn);
        }

        const bookData: NewBook = {

          title,

          author,

          category,

          isbn,

          totalCopies: total,

          availableCopies: available,

          cover: '📚'

        };

        const existing = this.books.find(book => {

          if (isbn) {

            return String(book.isbn || '').trim() === isbn;

          }

          return (

            book.title.trim().toLowerCase() === title.toLowerCase() &&

            String(book.author || '').trim().toLowerCase() ===
              author.toLowerCase()

          );

        });

        try {

          const request = existing
            ? this.bookApi.updateBook(existing.id, bookData)
            : this.bookApi.addBook(bookData);

          const savedBook = await firstValueFrom(
            request.pipe(timeout(15000))
          );

          if (existing) {

            report.updated++;

            this.books = this.books.map(book =>
              book.id === savedBook.id ? savedBook : book
            );

          } else {

            report.added++;

            this.books = [savedBook, ...this.books];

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
              'Database could not save this book.'

          });

        }

      }

      this.showMessage('Refreshing books from database...');

      this.books = await firstValueFrom(
        this.bookApi.getBooks().pipe(timeout(15000))
      );

      this.importReport = report;

      this.showMessage(
        `Excel import complete: ${report.added} added, ${report.updated} updated, ${report.skipped} skipped, ${report.failed} failed.`,
        report.skipped > 0 || report.failed > 0
          ? 'error'
          : 'success'
      );

      console.log('Book Excel import report:', report);

    } catch (error: any) {

      console.error('Book Excel import error:', error);

      this.showMessage(
        error?.error?.message ||
        error?.message ||
        'Excel import failed. Check the browser Console for the exact error.',
        'error'
      );

    } finally {

      this.importing = false;

      input.value = '';

    }

  }

  // ======================================
  // STUDENT EXCEL IMPORT
  // ======================================

  async importStudentsExcel(event: Event): Promise<void> {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file || this.importing) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {

      this.showMessage(
        'Please select an .xlsx Excel file.',
        'error'
      );

      input.value = '';

      return;

    }

    if (file.size > 5 * 1024 * 1024) {

      this.showMessage(
        'Excel file must be smaller than 5 MB.',
        'error'
      );

      input.value = '';

      return;

    }

    this.importing = true;

    this.studentImportReport = null;

    const localErrors: StudentImportRowError[] = [];

    const studentsToImport: NewStudent[] = [];

    let totalRows = 0;

    try {

      this.showMessage('Reading student Excel file...');

      const rows = await this.readExcel(file);

      if (rows.length < 2) {

        this.showMessage(
          'Excel file has no student records.',
          'error'
        );

        return;

      }

      const headers = rows[0].map(value =>
        this.normalizeHeader(value)
      );

      console.log('Student Excel headers:', headers);

      const nameIndex = this.findExcelColumn(headers, [
        'student name',
        'studentname',
        'name',
        'full name',
        'student',
        'name of student'
      ]);

      const mobileIndex = this.findExcelColumn(headers, [
        'mobile number',
        'mobilenumber',
        'mobile',
        'mobile no',
        'mobileno',
        'phone',
        'phone number',
        'contact number'
      ]);

      const emailIndex = this.findExcelColumn(headers, [
        'email',
        'email address',
        'e mail'
      ]);

      const departmentIndex = this.findExcelColumn(headers, [
        'department',
        'department name',
        'branch',
        'course'
      ]);

      const classIndex = this.findExcelColumn(headers, [
        'class',
        'student class',
        'studentclass',
        'year',
        'standard',
        'semester'
      ]);

      console.log('Detected student Excel columns:', {
        nameIndex,
        mobileIndex,
        emailIndex,
        departmentIndex,
        classIndex
      });

      if (nameIndex < 0) {

        this.showMessage(
          'Student Name column is compulsory. Supported headers: Student Name, studentName, Name of Student.',
          'error'
        );

        return;

      }

      if (mobileIndex < 0) {

        this.showMessage(
          'Mobile Number column is compulsory. Supported headers: Mobile Number, mobileNumber, Mobile No.',
          'error'
        );

        return;

      }

      const dataRows = rows
        .map((row, index) => ({
          row,
          excelRow: index + 1
        }))
        .slice(1)
        .filter(item =>
          item.row.some(value =>
            String(value ?? '').trim() !== ''
          )
        );

      totalRows = dataRows.length;

      if (dataRows.length === 0) {

        this.showMessage(
          'No student records found below the header row.',
          'error'
        );

        return;

      }

      const uploadedMobiles = new Set<string>();

      for (const item of dataRows) {

        const row = item.row;

        const excelRow = item.excelRow;

        const studentName = this.cell(row, nameIndex);

        const rawMobile = this.cell(row, mobileIndex)
          .replace(/[\s-]/g, '');

        const email = this.cell(row, emailIndex).toLowerCase();

        const department = this.cell(row, departmentIndex);

        const studentClass = this.cell(row, classIndex);

        if (!studentName) {

          localErrors.push({

            row: excelRow,

            message: 'Student name is missing.'

          });

          continue;

        }

        if (!rawMobile) {

          localErrors.push({

            row: excelRow,

            message: 'Mobile number is missing.'

          });

          continue;

        }

        if (!/^\d{10}$/.test(rawMobile)) {

          localErrors.push({

            row: excelRow,

            message: 'Mobile number must contain exactly 10 digits.'

          });

          continue;

        }

        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {

          localErrors.push({

            row: excelRow,

            message: 'Invalid email address.'

          });

          continue;

        }

        if (uploadedMobiles.has(rawMobile)) {

          localErrors.push({

            row: excelRow,

            message: 'Duplicate mobile number found in this Excel file.'

          });

          continue;

        }

        uploadedMobiles.add(rawMobile);

        studentsToImport.push({

          studentName,

          mobileNumber: rawMobile,

          email,

          department,

          studentClass

        });

      }

      if (studentsToImport.length === 0) {

        this.studentImportReport = {

          total: totalRows,

          added: 0,

          updated: 0,

          skipped: localErrors.length,

          failed: 0,

          errors: localErrors

        };

        this.showMessage(
          `No valid student rows found. ${localErrors.length} rows skipped. Check the import report.`,
          'error'
        );

        return;

      }

      console.log(
        'Sending student records to backend:',
        studentsToImport.length
      );

      this.showMessage(
        `Uploading ${studentsToImport.length} student records to database...`
      );

      const response: any = await firstValueFrom(
        this.studentApi
          .importStudents(studentsToImport)
          .pipe(timeout(60000))
      );

      console.log('Student bulk import API response:', response);

      if (response?.success === false) {

        throw new Error(
          response?.message || 'Backend rejected the student import.'
        );

      }

      const result = response?.results ?? response;

      const backendErrors: StudentImportRowError[] =
        Array.isArray(result?.errors)
          ? result.errors.map((error: any) => ({

              row: Number(error.row || 0),

              message: String(error.message || 'Import error')

            }))
          : [];

      const added = Number(result?.added || 0);

      const updated = Number(result?.updated || 0);

      const backendSkipped = Number(result?.skipped || 0);

      const failed = Number(result?.failed || 0);

      const skipped = localErrors.length + backendSkipped;

      this.studentImportReport = {

        total: totalRows,

        added,

        updated,

        skipped,

        failed,

        errors: [...localErrors, ...backendErrors]

      };

      this.showMessage(
        `Student Excel import complete: ${added} added, ${updated} updated, ${skipped} skipped, ${failed} failed.`,
        skipped > 0 || failed > 0 ? 'error' : 'success'
      );

      console.log(
        'Student Excel import report:',
        this.studentImportReport
      );

      this.refreshStudents();

    } catch (error: any) {

      console.error('Student Excel import error:', error);

      const errorMessage =
        error?.error?.message ||
        error?.message ||
        'Student Excel import failed. Check the browser Console for details.';

      this.showMessage(errorMessage, 'error');

      this.studentImportReport = {

        total: totalRows,

        added: 0,

        updated: 0,

        skipped: localErrors.length,

        failed: Math.max(
          0,
          totalRows - localErrors.length
        ),

        errors: [
          ...localErrors,
          {
            row: 0,
            message: errorMessage
          }
        ]

      };

    } finally {

      this.importing = false;

      input.value = '';

      this.cdr.detectChanges();

    }

  }

  // ======================================
  // BOOK REQUESTS
  // ======================================

  approveRequest(id: number): void {

    this.libraryService.approveRequest(id);

    this.refreshRequests();

    // Remove approved request from unread notifications.
    this.unreadRequestIds = this.unreadRequestIds.filter(
      requestId => requestId !== Number(id)
    );

    this.saveUnreadRequestNotifications();

    this.showMessage('Book request approved and issued.');

  }

  rejectRequest(id: number): void {

    this.libraryService.rejectRequest(id);

    this.refreshRequests();

    // Remove rejected request from unread notifications.
    this.unreadRequestIds = this.unreadRequestIds.filter(
      requestId => requestId !== Number(id)
    );

    this.saveUnreadRequestNotifications();

    this.showMessage('Book request rejected.');

  }

  // ======================================
  // BOOK RETURNS
  // ======================================

  approveReturn(id: number): void {

    this.libraryService.approveReturn(id);

    this.refreshAll();

    this.showMessage('Book return confirmed successfully.');

  }

}
