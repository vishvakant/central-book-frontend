
import {
  Component,
  OnInit,
  OnDestroy,
  HostListener
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthService, StudentDetails } from '../../core/services/auth.service';

import {
  LibraryDemoService,
  LibraryBook,
  BookRequest,
  IssuedBook
} from '../../core/services/library-demo.service';

@Component({
  selector: 'app-student-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './student-dashboard.html',
  styleUrls: ['./student-dashboard.css']
})
export class StudentDashboard implements OnInit, OnDestroy {

  student: StudentDetails | null = null;
  activePage = 'Dashboard';

  books: LibraryBook[] = [];
  requests: BookRequest[] = [];
  issuedBooks: IssuedBook[] = [];
  history: IssuedBook[] = [];

  searchText = '';
  selectedCategory = 'All Categories';
  availabilityFilter = 'all';
  sortBy = 'title';

  selectedBookIds: number[] = [];
  photoPreview = '';

  message = '';
  messageType: 'success' | 'error' = 'success';
  sendingRequest = false;

  // Timers
  private navigationTimer?: ReturnType<typeof setTimeout>;
  private inactivityTimer?: ReturnType<typeof setTimeout>;

  // Timer settings
  private readonly INACTIVITY_LIMIT = 10000;
  private readonly REQUEST_LOGOUT_DELAY = 5000;

  // Prevent activity from restarting timer during request logout
  private requestLogoutPending = false;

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

  constructor(
    private auth: AuthService,
    private router: Router,
    public library: LibraryDemoService
  ) {}

  // ==========================================
  // INITIALIZATION
  // ==========================================

  ngOnInit(): void {

    if (
      !this.auth.isLoggedIn() ||
      this.auth.getRole() !== 'STUDENT'
    ) {
      this.redirectToLogin();
      return;
    }

    this.student = this.auth.getStudent();

    if (!this.student) {
      this.student = {
        studentName: 'Demo Student',
        mobileNumber: '9876543210',
        department: 'Computer Science',
        studentClass: 'TY BCS',
        email: 'student@example.com'
      };
    }

    this.photoPreview =
      localStorage.getItem('studentProfilePhoto') || '';

    this.refreshData();

    // Start 10-second inactivity timer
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

    if (this.requestLogoutPending) {
      return;
    }

    if (!this.auth.isLoggedIn()) {
      return;
    }

    this.resetInactivityTimer();
  }

  // ==========================================
  // RESET INACTIVITY TIMER
  // ==========================================

  private resetInactivityTimer(): void {

    if (this.requestLogoutPending) {
      return;
    }

    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
    }

    this.inactivityTimer = setTimeout(() => {

      this.message = 'You were logged out due to inactivity.';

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

    if (this.navigationTimer) {
      clearTimeout(this.navigationTimer);
      this.navigationTimer = undefined;
    }
  }

  // ==========================================
  // LOGOUT AND REDIRECT
  // ==========================================

  private logoutAndRedirect(): void {

    this.clearAllTimers();

    this.requestLogoutPending = true;

    this.auth.logout();

    this.router.navigate(
      ['/student/login'],
      { replaceUrl: true }
    );
  }

  private redirectToLogin(): void {

    this.clearAllTimers();

    this.router.navigate(
      ['/student/login'],
      { replaceUrl: true }
    );
  }

  // ==========================================
  // DESTROY
  // ==========================================

  ngOnDestroy(): void {
    this.clearAllTimers();
  }

  // ==========================================
  // STUDENT DETAILS
  // ==========================================

  get studentName(): string {
    return this.student?.studentName ||
      this.student?.name ||
      'Student';
  }

  get mobileNumber(): string {
    return this.student?.mobileNumber || '';
  }

  get department(): string {
    return this.student?.department || 'Not available';
  }

  get studentClass(): string {
    return this.student?.studentClass || 'Not available';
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

  get filteredBooks(): LibraryBook[] {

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
  // SELECTED BOOKS
  // ==========================================

  get selectedCount(): number {
    return this.selectedBookIds.length;
  }

  get selectedBooks(): LibraryBook[] {
    return this.books.filter(book =>
      this.selectedBookIds.includes(book.id)
    );
  }

  // ==========================================
  // REQUESTS
  // ==========================================

  get pendingRequests(): BookRequest[] {
    return this.requests.filter(request =>
      request.status === 'Pending'
    );
  }

  // ==========================================
  // ISSUED BOOKS
  // ==========================================

  get activeIssuedBooks(): IssuedBook[] {

    return this.issuedBooks.filter(book =>
      ['Issued', 'Overdue', 'Return Requested']
        .includes(book.status)
    );
  }

  get returnRequests(): IssuedBook[] {
    return this.issuedBooks.filter(book =>
      book.status === 'Return Requested'
    );
  }

  get returnedBooks(): IssuedBook[] {
    return this.history;
  }

  // ==========================================
  // NOTIFICATIONS
  // ==========================================

  get notifications(): string[] {

    const messages: string[] = [];

    this.requests.forEach(request => {

      if (request.status === 'Issued') {

        messages.push(
          `${request.bookTitle}: Your request was approved and the book was issued.`
        );

      } else if (request.status === 'Rejected') {

        messages.push(
          `${request.bookTitle}: Your book request was rejected.`
        );

      }

    });

    this.issuedBooks.forEach(book => {

      if (book.status === 'Return Requested') {

        messages.push(
          `${book.bookTitle}: Your return request is waiting for librarian approval.`
        );

      } else if (book.status === 'Overdue') {

        messages.push(
          `${book.bookTitle}: This book is overdue. Please return it.`
        );

      }

    });

    return messages;
  }

  // ==========================================
  // REFRESH DATA
  // ==========================================

  refreshData(): void {

    this.books = this.library.getBooks();

    this.requests =
      this.library.getStudentRequests(this.mobileNumber);

    this.issuedBooks =
      this.library.getStudentIssuedBooks(this.mobileNumber);

    this.history =
      this.library.getStudentHistory(this.mobileNumber);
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
    book: LibraryBook,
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

  isBookSelected(bookId: number): boolean {
    return this.selectedBookIds.includes(bookId);
  }

  // ==========================================
  // SEND BOOK REQUEST
  // ==========================================

  sendSelectedRequests(): void {

    if (this.sendingRequest || this.requestLogoutPending) {
      return;
    }

    if (!this.selectedBookIds.length) {

      this.showMessage(
        'Please select at least one available book.',
        'error'
      );

      return;
    }

    let successCount = 0;

    const errors: string[] = [];

    this.sendingRequest = true;

    for (const bookId of [...this.selectedBookIds]) {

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

        this.library.requestBook(
          this.studentName,
          this.mobileNumber,
          bookId
        );

        successCount++;

      } catch (error) {

        errors.push(
          error instanceof Error
            ? error.message
            : 'Request failed.'
        );

      }
    }

    this.selectedBookIds = [];

    this.refreshData();

    // All requests successfully submitted
    if (successCount > 0 && errors.length === 0) {

      this.requestLogoutPending = true;

      // Stop inactivity timer
      if (this.inactivityTimer) {
        clearTimeout(this.inactivityTimer);
        this.inactivityTimer = undefined;
      }

      this.showMessage(
        `✓ Successfully sent ${successCount} book request(s) to the librarian! You will be redirected to Student Login in 5 seconds.`,
        'success'
      );

      // Automatically logout after 5 seconds
      this.navigationTimer = setTimeout(() => {

        this.logoutAndRedirect();

      }, this.REQUEST_LOGOUT_DELAY);

    } else if (successCount > 0) {

      this.sendingRequest = false;

      this.showMessage(
        `${successCount} request(s) sent. ${errors.join(' ')}`,
        'error'
      );

    } else {

      this.sendingRequest = false;

      this.showMessage(
        errors.join(' ') ||
        'Unable to send book request.',
        'error'
      );

    }
  }

  // ==========================================
  // RETURN BOOK REQUEST
  // ==========================================

  sendReturnRequest(book: IssuedBook): void {

    try {

      this.library.requestReturn(book.id);

      this.refreshData();

      this.showMessage(
        'Return request sent successfully to the librarian.',
        'success'
      );

    } catch (error) {

      this.showMessage(
        error instanceof Error
          ? error.message
          : 'Unable to submit return request.',
        'error'
      );

    }
  }

  // ==========================================
  // UPLOAD PROFILE PHOTO
  // ==========================================

  uploadPhoto(event: Event): void {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file) return;

    if (
      !['image/jpeg', 'image/png', 'image/webp']
        .includes(file.type)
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
