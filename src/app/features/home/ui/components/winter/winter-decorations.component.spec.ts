import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { isWinterSeason, winterSeason } from './winter-decorations.component';

@Component({ template: '' })
class SeasonHost {
    readonly active = winterSeason();
}

describe('New Year decorations', () => {
    it('uses the local date across the year boundary', () => {
        expect(isWinterSeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
        expect(isWinterSeason(new Date(2026, 11, 1))).toBe(true);
        expect(isWinterSeason(new Date(2027, 0, 14, 23, 59))).toBe(true);
        expect(isWinterSeason(new Date(2027, 0, 15))).toBe(false);
        expect(isWinterSeason(new Date(2027, 6, 1))).toBe(false);
    });

    it('updates at midnight and on resuming an open app', () => {
        vi.useFakeTimers();
        try {
            vi.setSystemTime(new Date(2026, 10, 30, 23, 59, 59));
            const fixture = TestBed.createComponent(SeasonHost);
            fixture.detectChanges();
            expect(fixture.componentInstance.active()).toBe(false);
            vi.advanceTimersByTime(1000);
            expect(fixture.componentInstance.active()).toBe(true);
            vi.setSystemTime(new Date(2027, 0, 15));
            document.dispatchEvent(new Event('visibilitychange'));
            expect(fixture.componentInstance.active()).toBe(false);
            fixture.destroy();
        } finally {
            vi.useRealTimers();
        }
    });
});
